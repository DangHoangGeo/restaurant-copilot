type Environment = (name: string) => string | undefined;
type Client = {
  rpc(name: string, params: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
  from(table: string): {
    insert(row: Record<string, unknown>): PromiseLike<{ error: unknown }>;
  };
};

const FUNCTION_ENDPOINT = 'supabase.functions.create-monthly-partitions';

class HttpError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return null;
  }

  return authHeader.slice('Bearer '.length);
}

function assertInternalAccess(req: Request, env: Environment) {
  const configuredSecret = env('INTERNAL_FUNCTION_SECRET');

  if (!configuredSecret) {
    throw new HttpError('INTERNAL_FUNCTION_SECRET is required for partition maintenance', 500);
  }

  const presentedSecret = req.headers.get('x-internal-function-secret') ?? getBearerToken(req);

  if (presentedSecret !== configuredSecret) {
    throw new HttpError('Unauthorized', 401);
  }
}

function getTargetDate(req: Request): string {
  const explicitDate = new URL(req.url).searchParams.get('date');

  if (!explicitDate) {
    return new Date().toISOString().slice(0, 10);
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(explicitDate)) {
    throw new HttpError('date must use YYYY-MM-DD format', 400);
  }

  return explicitDate;
}

function getMonthsAhead(req: Request): number {
  const rawMonthsAhead = new URL(req.url).searchParams.get('monthsAhead');

  if (!rawMonthsAhead) {
    return 3;
  }

  const monthsAhead = /^\d+$/.test(rawMonthsAhead) ? Number(rawMonthsAhead) : NaN;

  if (!Number.isInteger(monthsAhead) || monthsAhead < 0 || monthsAhead > 24) {
    throw new HttpError('monthsAhead must be an integer between 0 and 24', 400);
  }

  return monthsAhead;
}

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json' },
    status,
  });
}

async function writePartitionLog(
  supabase: Client,
  level: 'INFO' | 'ERROR',
  message: string,
  metadata: Record<string, unknown>,
) {
  const { error } = await supabase.from('logs').insert({
    level,
    endpoint: FUNCTION_ENDPOINT,
    message,
    metadata,
  });

  if (error) {
    console.warn('Partition maintenance log insert skipped');
  }
}

async function sendFailureAlert(env: Environment, message: string, metadata: Record<string, unknown>) {
  const webhookUrl =
    env('PARTITION_MAINTENANCE_ALERT_WEBHOOK_URL') ??
    env('PLATFORM_ADMIN_ALERT_WEBHOOK_URL');

  if (!webhookUrl) {
    return;
  }

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: message,
        source: FUNCTION_ENDPOINT,
        metadata,
      }),
    });

    if (!response.ok) {
      console.warn(`Partition maintenance alert failed with status ${response.status}`);
    }
  } catch {
    console.warn('Partition maintenance alert failed');
  }
}

export async function handleMaintenance(
  req: Request, env: Environment, createClient: (url: string, key: string) => Client,
) {
  let supabase: Client | null = null;
  const mode = new URL(req.url).searchParams.get('mode') ?? 'maintain';
  let targetDate = new Date().toISOString().slice(0, 10);
  let monthsAhead = 3;

  try {
    assertInternalAccess(req, env);
    if (mode !== 'maintain' && mode !== 'check') {
      throw new HttpError('Invalid mode', 400);
    }
    targetDate = getTargetDate(req);
    monthsAhead = getMonthsAhead(req);
    const url = env('SUPABASE_URL');
    const key = env('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) throw new Error();

    supabase = createClient(url, key);
    const check = mode === 'check';
    const { data, error } = await supabase.rpc(
      check ? 'get_order_partition_health' : 'create_monthly_order_partitions',
      { p_start_date: targetDate, p_months_ahead: monthsAhead },
    );
    const health = check ? data : (data as { health?: unknown } | null)?.health;
    if (error || (health as { healthy?: unknown } | null)?.healthy !== true) throw new Error();

    await writePartitionLog(supabase, 'INFO', 'Monthly order partitions are ready', {
      targetDate, monthsAhead, mode, result: data,
    });
    return jsonResponse({ success: true, targetDate, monthsAhead, result: data });
  } catch (error) {
    if (error instanceof HttpError && error.status < 500) {
      return jsonResponse({ success: false, error: error.message }, error.status);
    }
    const message = 'Monthly order partition maintenance failed';
    const metadata = { targetDate, monthsAhead, mode: mode === 'check' ? 'check' : 'maintain' };
    await sendFailureAlert(env, message, metadata);
    if (supabase) {
      await writePartitionLog(supabase, 'ERROR', message, metadata)
        .catch(() => console.warn('Partition maintenance log unavailable'));
    }
    return jsonResponse({ success: false, error: message }, 500);
  }
}
