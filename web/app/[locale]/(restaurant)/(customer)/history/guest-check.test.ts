import type { OrderItem } from "./types";
import { checkTotals, groupIntoRounds, itemStatusOf, lineAmount } from "./guest-check";

function line(partial: Partial<OrderItem> & Pick<OrderItem, "id" | "created_at">): OrderItem {
  return {
    quantity: 1,
    status: "new",
    name_en: "Beef pho",
    name_ja: "牛肉のフォー",
    name_vi: "Phở bò",
    unit_price: 900,
    total: 900,
    menu_item_id: "pho",
    ...partial,
  };
}

const FIRST = "2026-12-21T03:00:00.123+00:00";
const SECOND = "2026-12-21T03:12:41.456+00:00";

describe("guest check", () => {
  it("groups kitchen lines into the sends that wrote them, in order", () => {
    const rounds = groupIntoRounds([
      line({ id: "c", created_at: SECOND }),
      line({ id: "a", created_at: FIRST }),
      line({ id: "b", created_at: FIRST, total: 450 }),
    ]);
    expect(rounds.map((round) => [round.number, round.sentAt, round.items.map((i) => i.id)])).toEqual([
      [1, FIRST, ["a", "b"]],
      [2, SECOND, ["c"]],
    ]);
  });

  it("totals only what the guest still owes: cancelled lines drop out", () => {
    const items = [
      line({ id: "a", created_at: FIRST, total: 1000 }),
      line({ id: "b", created_at: FIRST, total: 450, status: "canceled" }),
    ];
    expect(checkTotals(items, 1450, 0)).toEqual({ subtotal: 1000, tax: 0, total: 1000 });
  });

  it("shows zero when every line was cancelled, not the order's old total", () => {
    const items = [line({ id: "a", created_at: FIRST, status: "canceled" })];
    expect(checkTotals(items, 900, 0).total).toBe(0);
  });

  it("falls back to the order total only when no lines came back", () => {
    expect(checkTotals([], 1100, 100)).toEqual({ subtotal: 1000, tax: 100, total: 1100 });
  });

  it("never reads an unknown status as further along than received", () => {
    expect(itemStatusOf("teleported")).toBe("new");
    expect(itemStatusOf(null)).toBe("new");
    expect(itemStatusOf("ready")).toBe("ready");
  });

  it("uses the price recorded at order time when the line has no total", () => {
    const item = line({ id: "a", created_at: FIRST, unit_price: 900, price_at_order: 1000, quantity: 2 });
    expect(lineAmount({ ...item, total: undefined as unknown as number })).toBe(2000);
  });
});
