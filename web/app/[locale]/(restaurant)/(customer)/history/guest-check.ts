import type { OrderItem, OrderItemStatus } from "./types";

const ITEM_STATUSES: OrderItemStatus[] = [
  "new",
  "ordered",
  "preparing",
  "ready",
  "served",
  "canceled",
];

/** Unknown or missing statuses read as received, never as further along. */
export function itemStatusOf(status?: string | null): OrderItemStatus {
  return status && ITEM_STATUSES.includes(status as OrderItemStatus)
    ? (status as OrderItemStatus)
    : "new";
}

export function lineAmount(item: OrderItem): number {
  return item.total ?? (item.price_at_order ?? item.unit_price) * item.quantity;
}

export interface GuestCheckRound {
  /** 1-based, in the order the table sent them. */
  number: number;
  sentAt: string;
  items: OrderItem[];
}

/**
 * Groups kitchen lines into the sends that created them. Lines written by one
 * send share their creation time, so a table sees "1st order · 12:03" rather
 * than one undifferentiated list.
 */
export function groupIntoRounds(items: OrderItem[]): GuestCheckRound[] {
  const byTime = new Map<string, OrderItem[]>();
  for (const item of items) {
    const key = item.created_at ?? "";
    const list = byTime.get(key);
    if (list) list.push(item);
    else byTime.set(key, [item]);
  }
  return Array.from(byTime.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([sentAt, roundItems], index) => ({
      number: index + 1,
      sentAt,
      items: roundItems,
    }));
}

/** Amounts the guest owes so far: cancelled lines are excluded. */
export function checkTotals(
  items: OrderItem[],
  orderTotal: number | null | undefined,
  tax: number | null | undefined,
): { subtotal: number; tax: number; total: number } {
  const taxAmount = tax ?? 0;
  const itemSubtotal = items.reduce(
    (sum, item) =>
      itemStatusOf(item.status) === "canceled" ? sum : sum + lineAmount(item),
    0,
  );
  // Without lines (an older reply) fall back to the order's own total.
  const subtotal = items.length
    ? itemSubtotal
    : Math.max((orderTotal ?? 0) - taxAmount, 0);
  return { subtotal, tax: taxAmount, total: subtotal + taxAmount };
}
