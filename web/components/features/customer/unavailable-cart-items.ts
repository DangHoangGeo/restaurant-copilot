import type { CartItem } from "./CartContext";
import { getLocalizedText } from "@/lib/customerUtils";

export interface UnavailableCartSplit {
  /** Cart lines the guest can still send. */
  remaining: CartItem[];
  /** Cart lines to drop, every size and topping variant of each refused dish. */
  removed: CartItem[];
  /** Localized dish names, once each, in cart order. */
  removedNames: string[];
}

/**
 * Splits the cart after checkout refused some dishes. Only lines for the
 * refused dishes are dropped; the rest of the cart stays as the guest left it.
 */
export function splitUnavailableCartItems(
  cart: CartItem[],
  unavailableItemIds: readonly string[],
  locale: string,
): UnavailableCartSplit {
  const refused = new Set(unavailableItemIds);
  const remaining: CartItem[] = [];
  const removed: CartItem[] = [];
  const removedNames: string[] = [];
  const named = new Set<string>();

  for (const line of cart) {
    if (!refused.has(line.itemId)) {
      remaining.push(line);
      continue;
    }
    removed.push(line);
    if (!named.has(line.itemId)) {
      named.add(line.itemId);
      removedNames.push(
        getLocalizedText(
          { name_en: line.name_en, name_ja: line.name_ja ?? "", name_vi: line.name_vi ?? "" },
          locale,
        ),
      );
    }
  }

  return { remaining, removed, removedNames };
}

/** Reads the dish IDs from a 409 checkout response, or null for any other failure. */
export function readUnavailableItemIds(status: number, body: unknown): string[] | null {
  if (status !== 409 || !body || typeof body !== "object") return null;
  const record = body as { code?: unknown; unavailableItemIds?: unknown };
  if (record.code !== "ITEMS_UNAVAILABLE" || !Array.isArray(record.unavailableItemIds)) {
    return null;
  }
  return record.unavailableItemIds.filter((id): id is string => typeof id === "string");
}
