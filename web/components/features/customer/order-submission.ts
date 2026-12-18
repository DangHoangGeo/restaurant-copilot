import { readUnavailableItemIds } from "./unavailable-cart-items";

/**
 * What one attempt to send the cart told us. Only "unknown" leaves open
 * whether the kitchen has the order; every other outcome is definite.
 */
export type OrderSendOutcome =
  | { kind: "accepted"; replayed: boolean }
  | { kind: "unavailable"; itemIds: string[] }
  | { kind: "closed" }
  | { kind: "changed" }
  | { kind: "refused" }
  | { kind: "unknown" };

export interface OrderSendResponse {
  status: number;
  body: unknown;
}

/** RFC 4122 version 4, also on plain-HTTP origins without randomUUID. */
export function newSubmissionId(): string {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function bodyField(body: unknown, field: string): unknown {
  return typeof body === "object" && body !== null
    ? (body as Record<string, unknown>)[field]
    : undefined;
}

export function classifyOrderResponse(response: OrderSendResponse | null): OrderSendOutcome {
  if (!response) return { kind: "unknown" };
  const { status, body } = response;

  if (status >= 200 && status < 300 && bodyField(body, "success") === true) {
    return { kind: "accepted", replayed: bodyField(body, "replayed") === true };
  }
  const itemIds = readUnavailableItemIds(status, body);
  if (itemIds) return { kind: "unavailable", itemIds };
  if (status === 409 && bodyField(body, "code") === "SESSION_CLOSED") return { kind: "closed" };
  if (status === 409 && bodyField(body, "code") === "SUBMISSION_CHANGED") return { kind: "changed" };
  // Server errors, gateway timeouts and unreadable answers may follow a
  // commit. Other refusals happen before anything is written.
  if (status >= 500 || status === 408 || (status >= 200 && status < 300)) {
    return { kind: "unknown" };
  }
  return { kind: "refused" };
}

/**
 * Sends one deliberate round, retrying an unknown outcome with the same
 * submission ID. The server returns the recorded result for a send that
 * already landed, so a retry never orders twice.
 */
export async function sendOrderRound(
  attempt: () => Promise<OrderSendResponse>,
  retryDelaysMs: readonly number[] = [800, 2000],
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<OrderSendOutcome> {
  for (let index = 0; ; index++) {
    let response: OrderSendResponse | null = null;
    try {
      response = await attempt();
    } catch {
      response = null;
    }
    const outcome = classifyOrderResponse(response);
    if (outcome.kind !== "unknown" || index >= retryDelaysMs.length) {
      return outcome;
    }
    await wait(retryDelaysMs[index]);
  }
}
