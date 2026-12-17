/** @jest-environment node */
import { NextRequest } from "next/server";

const mockError = jest.fn();
const mockLimit = jest.fn();

jest.mock("@/lib/logger", () => ({
  logger: { error: (...args: unknown[]) => mockError(...args), warn: jest.fn(), info: jest.fn() },
}));
const mockRedis = jest.fn();
const mockRatelimit = jest.fn();

jest.mock("@upstash/redis", () => ({
  Redis: jest.fn().mockImplementation((options: unknown) => mockRedis(options)),
}));
jest.mock("@upstash/ratelimit", () => {
  const Ratelimit = jest.fn().mockImplementation((options: unknown) => {
    mockRatelimit(options);
    return { limit: () => mockLimit() };
  });
  Object.assign(Ratelimit, { slidingWindow: jest.fn() });
  return { Ratelimit };
});

type RateLimitModule = typeof import("../rateLimit");

function loadWithSharedStore(): RateLimitModule {
  process.env.UPSTASH_REDIS_URL = "http://127.0.0.1:9";
  process.env.UPSTASH_REDIS_TOKEN = "local-placeholder";
  let loaded: RateLimitModule | undefined;
  jest.isolateModules(() => {
    loaded = jest.requireActual<RateLimitModule>("../rateLimit");
  });
  return loaded!;
}

const request = () =>
  new NextRequest("https://example.com/api/test", {
    method: "POST",
    headers: { origin: "https://example.com", "x-forwarded-for": "203.0.113.20" },
  });

afterEach(() => {
  delete process.env.UPSTASH_REDIS_URL;
  delete process.env.UPSTASH_REDIS_TOKEN;
  mockError.mockReset();
  mockLimit.mockReset();
  mockRedis.mockReset();
  mockRatelimit.mockReset();
});

it("keeps serving with the instance limit while the shared store is down", async () => {
  const { rateLimit, __resetRateLimitMemoryStore } = loadWithSharedStore();
  __resetRateLimitMemoryStore();
  mockLimit.mockRejectedValue(new TypeError("fetch failed"));

  expect(await rateLimit(request(), { max: 2, window: "60s" }, "orders")).toBeNull();
  expect(await rateLimit(request(), { max: 2, window: "60s" }, "orders")).toBeNull();
  expect((await rateLimit(request(), { max: 2, window: "60s" }, "orders"))?.status).toBe(429);
  // Logged once, without the raw error or client address.
  expect(mockError).toHaveBeenCalledTimes(1);
  expect(mockError).toHaveBeenCalledWith("orders", expect.any(String), { errorName: "TypeError" });
});

it("uses the shared store result when it is available", async () => {
  const { rateLimit } = loadWithSharedStore();
  mockLimit.mockResolvedValue({ success: false, limit: 1, remaining: 0, reset: Date.now() + 1000 });
  expect((await rateLimit(request(), { max: 1, window: "60s" }, "orders"))?.status).toBe(429);
  expect(mockError).not.toHaveBeenCalled();
});

it("applies the instance limit when the shared store times out", async () => {
  const { rateLimit, __resetRateLimitMemoryStore } = loadWithSharedStore();
  __resetRateLimitMemoryStore();
  // The library allows timed-out requests; they must still be counted.
  mockLimit.mockResolvedValue({
    success: true,
    limit: 2,
    remaining: 2,
    reset: Date.now() + 1000,
    reason: "timeout",
  });

  expect(await rateLimit(request(), { max: 2, window: "60s" }, "orders")).toBeNull();
  expect(await rateLimit(request(), { max: 2, window: "60s" }, "orders")).toBeNull();
  expect((await rateLimit(request(), { max: 2, window: "60s" }, "orders"))?.status).toBe(429);
  expect(mockError).toHaveBeenCalledTimes(1);
  expect(mockError).toHaveBeenCalledWith("orders", expect.any(String), { errorName: "timeout" });
});

it("bounds how long an unreachable store can hold a request", async () => {
  const { rateLimit } = loadWithSharedStore();
  mockLimit.mockResolvedValue({ success: true, limit: 1, remaining: 1, reset: Date.now() + 1000 });
  await rateLimit(request(), { max: 1, window: "60s" }, "orders");

  const { retry } = mockRedis.mock.calls[0][0] as {
    retry: { retries: number; backoff: (retryCount: number) => number };
  };
  const totalBackoff = Array.from({ length: retry.retries }, (_, i) => retry.backoff(i)).reduce(
    (sum, ms) => sum + ms,
    0,
  );
  const { timeout } = mockRatelimit.mock.calls[0][0] as { timeout: number };
  expect(timeout).toBeLessThanOrEqual(1000);
  expect(totalBackoff).toBeLessThan(timeout);
});
