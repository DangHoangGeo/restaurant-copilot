// Log only typed diagnostics. Never traverse arbitrary request or provider objects.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function diagnosticMetadata(input?: Record<string, unknown>) {
  const safe: Record<string, string | number> = {};
  if (!input) return safe;
  for (const key of [
    "requestId",
    "restaurantId",
    "userId",
    "orderId",
    "organizationId",
    "employeeId",
  ]) {
    const value = input[key];
    if (typeof value === "string" && uuid.test(value)) safe[key] = value;
  }
  for (const key of ["duration_ms", "status", "issueCount"]) {
    const value = input[key];
    if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
      safe[key] = value;
  }
  if (
    typeof input.method === "string" &&
    /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(input.method)
  ) {
    safe.method = input.method;
  }
  if (
    typeof input.code === "string" &&
    /^(?:[A-Z0-9]{5}|PGRST[0-9]{3})$/.test(input.code)
  ) {
    safe.code = input.code;
  }
  return safe;
}

// Browser events are untrusted, including the URL path and free-text message.
// Apply the same policy before transmission and again at ingestion.
export function clientDiagnostic(
  endpoint: string,
  message: string,
  metadata?: Record<string, unknown>,
) {
  if (endpoint === "update-password" && message === "Error checking session") {
    return { endpoint, message, metadata: {} };
  }
  const area =
    /^\/api\/v1\/(customer|owner|auth|restaurant|platform|user)(?:[/?#]|$)/.exec(
      endpoint,
    )?.[1];
  return {
    endpoint: area ? `/api/v1/${area}` : "client",
    message: message === "API response completed" ? message : "Client event",
    metadata: diagnosticMetadata({
      duration_ms: metadata?.duration_ms,
      status: metadata?.status,
      method: metadata?.method,
    }),
  };
}
