import type { CartItem } from "./CartContext";

/**
 * Keeps a guest's cart and any unconfirmed send in this browser tab, so a
 * language change or a reload does not lose choices or the send identity.
 *
 * Everything is scoped to one branch and one seating. A different seating
 * (the next party, or a reopened table) never inherits it. sessionStorage
 * ends with the tab, which suits a phone passed around a table. Prices here
 * are display copies only: the server recomputes every price at send.
 */

const VERSION = 1;
const MAX_AGE_MS = 12 * 60 * 60 * 1000;
const MAX_LINES = 60;

export interface StoredGuestOrder {
  lines: CartItem[];
  /** An attempted send whose outcome is still unknown. */
  pendingSubmissionId: string | null;
}

interface StoredRecord extends StoredGuestOrder {
  v: number;
  sessionId: string;
  savedAt: number;
}

export function guestOrderStorageKey(restaurantId: string): string {
  return `coorder_guest_order_${restaurantId}`;
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCartLine(value: unknown): value is CartItem {
  if (!isRecord(value)) return false;
  return (
    typeof value.uniqueId === "string" &&
    typeof value.itemId === "string" &&
    typeof value.name_en === "string" &&
    typeof value.price === "number" &&
    Number.isFinite(value.price) &&
    typeof value.qty === "number" &&
    Number.isInteger(value.qty) &&
    value.qty > 0 &&
    (value.selectedToppings === undefined ||
      Array.isArray(value.selectedToppings)) &&
    (value.notes === undefined || typeof value.notes === "string")
  );
}

/** Reads the saved order for this seating, or an empty one. */
export function readGuestOrder(
  restaurantId: string,
  sessionId: string,
  now: number = Date.now(),
): StoredGuestOrder {
  const empty: StoredGuestOrder = { lines: [], pendingSubmissionId: null };
  const store = storage();
  if (!store || !restaurantId || !sessionId) return empty;

  try {
    const raw = store.getItem(guestOrderStorageKey(restaurantId));
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed) ||
      parsed.v !== VERSION ||
      parsed.sessionId !== sessionId ||
      typeof parsed.savedAt !== "number" ||
      now - parsed.savedAt > MAX_AGE_MS
    ) {
      return empty;
    }
    const lines = Array.isArray(parsed.lines)
      ? parsed.lines.filter(isCartLine).slice(0, MAX_LINES)
      : [];
    const pending =
      typeof parsed.pendingSubmissionId === "string" &&
      UUID_PATTERN.test(parsed.pendingSubmissionId)
        ? parsed.pendingSubmissionId
        : null;
    return { lines, pendingSubmissionId: pending };
  } catch {
    return empty;
  }
}

/** Saves the order for this seating. Clears the record when nothing is left. */
export function writeGuestOrder(
  restaurantId: string,
  sessionId: string,
  order: StoredGuestOrder,
  now: number = Date.now(),
): void {
  const store = storage();
  if (!store || !restaurantId || !sessionId) return;

  try {
    const key = guestOrderStorageKey(restaurantId);
    if (order.lines.length === 0 && !order.pendingSubmissionId) {
      store.removeItem(key);
      return;
    }
    const record: StoredRecord = {
      v: VERSION,
      sessionId,
      savedAt: now,
      lines: order.lines.slice(0, MAX_LINES),
      pendingSubmissionId: order.pendingSubmissionId,
    };
    store.setItem(key, JSON.stringify(record));
  } catch {
    // Storage full or blocked: the order still works in memory.
  }
}
