/** @jest-environment node */
import { BranchQueueError, OPEN_TICKET_LIMIT, getBranchOrderQueue, resolveServiceDate } from "../branch-queue";

type Call = [string, ...unknown[]];
const tables = jest.fn();
jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: { from: (name: string) => tables(name) },
}));

/** A PostgREST-like chain that records every filter and resolves to `result`. */
function chain(result: { data: unknown; error: unknown }, calls: Call[]) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "gte", "lte", "order", "limit"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.maybeSingle = async () => result;
  builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return builder;
}

const branchRow = { id: "ueno", name: "Ueno", timezone: "Asia/Tokyo", currency: "JPY" };
const orderRow = (id: string, status = "serving", extra: Record<string, unknown> = {}) => ({
  id,
  status,
  guest_count: 2,
  total_amount: "1270.00",
  created_at: "2026-12-20T13:00:00Z",
  updated_at: null,
  tables: [{ id: "t3", name: "T3" }],
  order_items: [
    {
      id: `${id}-1`,
      order_id: id,
      quantity: 1,
      notes: "  ",
      status: "new",
      price_at_order: "1270.00",
      topping_ids: ["q"],
      created_at: "2026-12-20T13:00:00Z",
      menu_items: { id: "ga", code: null, name_en: "Chicken pho", name_ja: "鶏フォー", name_vi: "Phở gà", prep_station: null, tags: null },
      menu_item_sizes: [{ id: "l", size_key: "L", name_en: "Large", name_ja: "大", name_vi: "Lớn" }],
    },
  ],
  ...extra,
});

let orderCalls: Call[][];
let toppingCalls: Call[];
function setup({ open = [orderRow("o1")], closed = [] as unknown[], fail = "" } = {}) {
  orderCalls = [];
  toppingCalls = [];
  let orderReads = 0;
  tables.mockImplementation((name: string) => {
    if (name === "restaurants") return chain({ data: branchRow, error: fail === "branch" ? { message: "x" } : null }, []);
    if (name === "toppings") {
      return chain({ data: [{ id: "q", name_en: "Fried dough", name_ja: "揚げパン", name_vi: "Quẩy" }], error: fail === "toppings" ? { message: "x" } : null }, toppingCalls);
    }
    const calls: Call[] = [];
    orderCalls.push(calls);
    const rows = orderReads++ === 0 ? open : closed;
    return chain({ data: rows, error: fail === "orders" ? { message: "x" } : null }, calls);
  });
}

describe("branch order queue read", () => {
  const now = new Date("2026-12-20T16:30:00Z"); // 01:30 on 21 December in Tokyo

  it("reads every open ticket without a date filter and closed tickets for the Tokyo service day", async () => {
    setup();
    const queue = await getBranchOrderQueue("ueno", { now });
    expect(queue.today).toBe("2026-12-21");
    expect(queue.service_date).toBe("2026-12-21");
    const [openCalls, closedCalls] = orderCalls;
    expect(openCalls).toContainEqual(["eq", "restaurant_id", "ueno"]);
    expect(openCalls).toContainEqual(["in", "status", ["new", "serving"]]);
    expect(openCalls.some(([method]) => method === "gte" || method === "lte")).toBe(false);
    expect(openCalls).toContainEqual(["limit", OPEN_TICKET_LIMIT + 1]);
    expect(closedCalls).toContainEqual(["eq", "restaurant_id", "ueno"]);
    expect(closedCalls).toContainEqual(["gte", "created_at", "2026-12-21T00:00:00+09:00"]);
    expect(closedCalls).toContainEqual(["lte", "created_at", "2026-12-21T23:59:59.999+09:00"]);
    expect(toppingCalls).toContainEqual(["eq", "restaurant_id", "ueno"]);
  });

  it("returns guest toppings, size and amounts exactly as accepted", async () => {
    setup();
    const queue = await getBranchOrderQueue("ueno", { now });
    const [ticket] = queue.open;
    expect(ticket.table).toEqual({ id: "t3", name: "T3" });
    expect(ticket.total_amount).toBe(1270);
    expect(ticket.lines[0]).toMatchObject({
      price_at_order: 1270,
      notes: null,
      size: { size_key: "L", name_vi: "Lớn" },
      toppings: [{ id: "q", name_ja: "揚げパン" }],
    });
    expect(queue.branch.currency).toBe("JPY");
  });

  it("discloses truncation instead of silently dropping open tickets", async () => {
    setup({ open: Array.from({ length: OPEN_TICKET_LIMIT + 1 }, (_, index) => orderRow(`o${index}`)) });
    const queue = await getBranchOrderQueue("ueno", { now });
    expect(queue.open).toHaveLength(OPEN_TICKET_LIMIT);
    expect(queue.truncated.open).toBe(true);
  });

  it("fails the whole read when orders or modifier names cannot be read", async () => {
    setup({ fail: "orders" });
    await expect(getBranchOrderQueue("ueno", { now })).rejects.toMatchObject({ code: "unavailable" });
    setup({ fail: "toppings" });
    await expect(getBranchOrderQueue("ueno", { now })).rejects.toMatchObject({ code: "unavailable" });
  });

  it("accepts only today or earlier service dates inside the lookback window", () => {
    expect(resolveServiceDate(null, "2026-12-21")).toBe("2026-12-21");
    expect(resolveServiceDate("2026-12-20", "2026-12-21")).toBe("2026-12-20");
    for (const bad of ["2026-12-22", "2026-09-01", "21/12/2026", "2026-13-40"]) {
      expect(() => resolveServiceDate(bad, "2026-12-21")).toThrow(BranchQueueError);
    }
  });
});
