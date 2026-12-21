import type { BranchOrderQueue, QueueLine, QueueOrder } from "@/shared/types/order-queue";

/** Synthetic queue data for order queue tests. */
export const label = (en: string) => ({ name_en: en, name_ja: `${en}-ja`, name_vi: `${en}-vi` });

export function line(id: string, overrides: Partial<QueueLine> = {}): QueueLine {
  return {
    id,
    order_id: "o1",
    quantity: 1,
    notes: null,
    status: "new",
    price_at_order: 1000,
    created_at: `2026-12-21T06:00:0${id.length % 10}Z`,
    menu_item: { id: `m-${id}`, code: null, prep_station: "food", tags: [], ...label(`Dish ${id}`) },
    size: null,
    toppings: [],
    ...overrides,
  };
}

export function order(id: string, lines: QueueLine[], overrides: Partial<QueueOrder> = {}): QueueOrder {
  return {
    id,
    status: "serving",
    guest_count: 2,
    total_amount: 0,
    created_at: "2026-12-21T06:00:00Z",
    updated_at: null,
    table: { id: `t-${id}`, name: `T-${id}` },
    lines: lines.map((value) => ({ ...value, order_id: id })),
    ...overrides,
  };
}

export function queue(open: QueueOrder[], closed: QueueOrder[] = [], overrides: Partial<BranchOrderQueue> = {}): BranchOrderQueue {
  return {
    branch: { id: "ueno", name: "Ueno", timezone: "Asia/Tokyo", currency: "JPY" },
    service_date: "2026-12-21",
    today: "2026-12-21",
    as_of: "2026-12-21T06:10:00Z",
    open,
    closed,
    truncated: { open: false, closed: false },
    ...overrides,
  };
}
