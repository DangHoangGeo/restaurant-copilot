import { NextRequest } from 'next/server';
import { handleRateLimitError, handleCsrfError } from '@/lib/server/apiError';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { logger } from '@/lib/logger';

// Initialize Upstash Redis client only if env vars are present
let redis: Redis | undefined;

if (process.env.UPSTASH_REDIS_URL && process.env.UPSTASH_REDIS_TOKEN) {
  redis = new Redis({
    url: process.env.UPSTASH_REDIS_URL,
    token: process.env.UPSTASH_REDIS_TOKEN,
    // The client's default (5 retries, about 4.3 s of backoff) outlasts the
    // limiter timeout below, so an outage would hold every request ~5 s.
    retry: { retries: 2, backoff: (retryCount: number) => 50 * 2 ** retryCount },
  });
} else if (process.env.NODE_ENV === 'production') {
  throw new Error('UPSTASH_REDIS_URL and UPSTASH_REDIS_TOKEN are required in production');
} else {
  console.warn('Rate limiting using in-memory store. Not suitable for production.');
}

/**
 * Rate limiter configuration
 */
export interface RateLimitConfig {
  /** Maximum requests allowed within the window */
  max: number;
  /** Time window in seconds, e.g., "60s" */
  window: `${number}s` | `${number}m` | `${number}h` | `${number}d`;
}

/**
 * Predefined rate limit configurations
 */
export const RATE_LIMIT_CONFIGS = {
  // For state-changing operations (POST, PUT, PATCH, DELETE)
  MUTATION: { max: 20, window: '60s' },
  // For data fetching operations (GET)
  QUERY: { max: 100, window: '60s' },
  // For authentication endpoints
  AUTH: { max: 10, window: '15m' },
  // For file uploads
  UPLOAD: { max: 5, window: '60s' },
} as const;

type MemoryRateLimitEntry = {
  tokens: number;
  lastRefill: number;
};

const memoryRateLimitStore = new Map<string, MemoryRateLimitEntry>();

/**
 * Default key generator - uses IP address
 */
function defaultKeyGenerator(request: NextRequest): string {
  const ip = request.headers.get('x-forwarded-for')
    ?? request.headers.get('x-real-ip')
    ?? '127.0.0.1';
  return ip.split(',')[0]?.trim() || '127.0.0.1';
}

function windowToMs(window: RateLimitConfig['window']): number {
  const value = Number.parseInt(window.slice(0, -1), 10);
  const unit = window.slice(-1);

  switch (unit) {
    case 's':
      return value * 1000;
    case 'm':
      return value * 60 * 1000;
    case 'h':
      return value * 60 * 60 * 1000;
    case 'd':
      return value * 24 * 60 * 60 * 1000;
    default:
      return 60 * 1000;
  }
}

function consumeMemoryRateLimit(
  key: string,
  limit: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const entry = memoryRateLimitStore.get(key) || { tokens: limit, lastRefill: now };
  const timePassed = now - entry.lastRefill;

  entry.tokens = Math.min(limit, entry.tokens + (timePassed / windowMs) * limit);
  entry.lastRefill = now;

  if (entry.tokens >= 1) {
    entry.tokens -= 1;
    memoryRateLimitStore.set(key, entry);
    return true;
  }

  memoryRateLimitStore.set(key, entry);
  return false;
}

// One outage log per instance per minute avoids flooding the log store.
const STORE_OUTAGE_LOG_INTERVAL_MS = 60_000;
// Healthy shared-store calls take well under this; past it, use the instance limit.
const SHARED_STORE_TIMEOUT_MS = 1_000;
let lastStoreOutageLogAt = 0;

async function memoryRateLimit(
  endpoint: string,
  identifier: string,
  config: RateLimitConfig
) {
  const windowMs = windowToMs(config.window);
  const allowed = consumeMemoryRateLimit(
    `${endpoint}:${identifier}`,
    config.max,
    windowMs
  );

  if (!allowed) {
    return handleRateLimitError(endpoint, identifier, config.max, windowMs);
  }

  return null;
}

/**
 * A shared-store outage must not take down ordering, sign-in or signup, nor
 * let requests through unlimited. Keep a per-instance limit in force and make
 * the outage visible without logging the client address or raw error.
 */
async function applyInstanceLimit(
  endpoint: string,
  identifier: string,
  config: RateLimitConfig,
  errorName: string,
) {
  const now = Date.now();
  if (now - lastStoreOutageLogAt >= STORE_OUTAGE_LOG_INTERVAL_MS) {
    lastStoreOutageLogAt = now;
    await logger.error(endpoint, 'Shared rate limit store unavailable; using instance limit', {
      errorName,
    });
  }
  return memoryRateLimit(endpoint, identifier, config);
}

/**
 * Rate limiting middleware function
 */
export async function rateLimit(
  request: NextRequest,
  config: RateLimitConfig,
  endpoint: string = 'api'
) {
  const identifier = defaultKeyGenerator(request);

  if (!redis) {
    return memoryRateLimit(endpoint, identifier, config);
  }

  // Create a new ratelimiter instance for each request configuration
  const ratelimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(config.max, config.window),
    prefix: `ratelimit:${endpoint}`,
    // On timeout the library allows the request and reports reason "timeout";
    // that case falls back to the instance limit below.
    timeout: SHARED_STORE_TIMEOUT_MS,
  });

  let result: Awaited<ReturnType<Ratelimit['limit']>>;
  try {
    result = await ratelimiter.limit(identifier);
  } catch (error: unknown) {
    return applyInstanceLimit(
      endpoint,
      identifier,
      config,
      error instanceof Error ? error.name : 'unknown',
    );
  }

  if (result.reason === 'timeout') {
    return applyInstanceLimit(endpoint, identifier, config, 'timeout');
  }

  const { success, limit, reset } = result;

  if (!success) {
    return handleRateLimitError(
      endpoint,
      identifier,
      limit,
      reset - Date.now()
    );
  }

  return null;
}

/**
 * CSRF protection - validates origin header for same-site requests
 */
export function validateCSRF(request: NextRequest): boolean {
    // Allow requests in dev and test environments for easier local iteration.
    if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') {
        return true;
    }

    const origin = request.headers.get('origin');
    const referer = request.headers.get('referer');
    const host = request.headers.get('host');

    // If no origin header, check referer as fallback (some requests don't send origin)
    const sourceUrl = origin || referer;
    
    if (!sourceUrl || !host) {
        return false;
    }

    try {
        const sourceUrlObj = new URL(sourceUrl);
        const sourceHost = sourceUrlObj.host;
        
        // Allow exact host match
        if (sourceHost === host) {
            return true;
        }

        // Allow subdomain requests within the same root domain
        const rootDomain = process.env.NEXT_PUBLIC_PRODUCTION_URL || 'coorder.ai';
        
        // Check if both hosts belong to the same root domain
        const hostEndsWithRoot = host.endsWith(`.${rootDomain}`) || host === rootDomain;
        const sourceEndsWithRoot = sourceHost.endsWith(`.${rootDomain}`) || sourceHost === rootDomain;
        
        if (hostEndsWithRoot && sourceEndsWithRoot) {
            return true;
        }

        // Allow localhost for development/testing
        if (host.includes('localhost') && sourceHost.includes('localhost')) {
            return true;
        }

        // Allow Vercel preview URLs
        if (host.includes('vercel.app') && sourceHost.includes('vercel.app')) {
            return true;
        }

        return false;
    } catch {
        return false;
    }
}

/**
 * Combined rate limiting and CSRF protection middleware
 */
export async function protectEndpoint(
  request: NextRequest,
  config: RateLimitConfig,
  endpoint: string = 'api',
  requestId?: string
) {
  const method = request.method.toUpperCase();
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  if (isMutation && !validateCSRF(request)) {
    return handleCsrfError(
      endpoint,
      request,
      requestId
    );
  }

  // Then apply rate limiting
  return rateLimit(request, config, endpoint);
}

export function __resetRateLimitMemoryStore() {
  memoryRateLimitStore.clear();
  lastStoreOutageLogAt = 0;
}

// No cleanup function needed for Upstash Redis client
