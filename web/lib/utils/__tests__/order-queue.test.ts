import { label, line, order, queue } from "../__fixtures__/order-queue";
import {
  activeFilterCount,
  diffQueues,
  filterTickets,
  formatMoney,
  groupOutcome,
  lineStation,
  openLines,
  orderAmount,
  reachedStatus,
  ticketNextStep,
  unchangedLines,
} from "../order-queue";

describe("order queue model", () => {
  it("uses the prep station, then a drink tag, then food", () => {
    expect(lineStation(line("a", { menu_item: { ...line("a").menu_item!, prep_station: "other" } }))).toBe("other");
    expect(lineStation(line("b", { menu_item: { ...line("b").menu_item!, prep_station: null, tags: ["Drink"] } }))).toBe("drink");
    expect(lineStation(line("c", { menu_item: null }))).toBe("food");
  });

  it("counts a line moved further by a colleague as reached, but never a cancel", () => {
    expect(reachedStatus("served", "ready")).toBe(true);
    expect(reachedStatus("preparing", "ready")).toBe(false);
    expect(reachedStatus("canceled", "preparing")).toBe(false);
  });

  it("offers one group step for the earliest stage with work", () => {
    const lines = [line("a", { status: "ready" }), line("b"), line("c"), line("d", { status: "canceled" })];
    const step = ticketNextStep(lines);
    expect(step?.from).toBe("new");
    expect(step?.to).toBe("preparing");
    expect(step?.lines.map((value) => value.id)).toEqual(["b", "c"]);
    expect(ticketNextStep([line("x", { status: "served" })])).toBeNull();
  });

  it("totals accepted lines without adding size or toppings twice", () => {
    const sized = line("a", {
      quantity: 2,
      price_at_order: 1270,
      size: { id: "l", size_key: "L", ...label("Large") },
      toppings: [{ id: "q", ...label("Fried dough") }],
    });
    const canceled = line("b", { status: "canceled", price_at_order: 650 });
    expect(orderAmount(order("o1", [sized, canceled]))).toBe(2540);
    expect(orderAmount(order("o2", [], { total_amount: 300 }))).toBe(300);
    expect(formatMoney(1270, "JPY", "ja")).toMatch(/1,270/);
    expect(formatMoney(1270, "JPY", "ja")).not.toMatch(/\$/);
  });

  it("filters by search, station and view without hiding stations' tickets", () => {
    const drink = line("d", { menu_item: { ...line("d").menu_item!, prep_station: "drink" } });
    const q = queue([order("abc123", [line("a")]), order("zzz999", [drink])], [order("old000", [line("o", { status: "served" })], { status: "completed" })]);
    expect(filterTickets(q, { view: "open", station: "drink", search: "" }).map((value) => value.id)).toEqual(["zzz999"]);
    expect(filterTickets(q, { view: "open", station: "all", search: "T-abc" }).map((value) => value.id)).toEqual(["abc123"]);
    expect(filterTickets(q, { view: "closed", station: "all", search: "" }).map((value) => value.id)).toEqual(["old000"]);
    expect(activeFilterCount({ view: "closed", station: "drink", search: "x" }, "2026-12-20", "2026-12-21")).toBe(4);
    expect(activeFilterCount({ view: "open", station: "all", search: " " }, "2026-12-21", "2026-12-21")).toBe(0);
  });

  it("lists unserved open lines oldest first", () => {
    const rows = openLines(
      [
        order("o1", [line("late", { created_at: "2026-12-21T06:05:00Z" }), line("done", { status: "served" })]),
        order("o2", [line("early", { created_at: "2026-12-21T06:01:00Z" })]),
      ],
      "all",
    );
    expect(rows.map((row) => row.line.id)).toEqual(["early", "late"]);
  });

  it("reports added lines, missed cancellations and tickets that left the open list", () => {
    const before = queue([order("o1", [line("a")]), order("o2", [line("b")])]);
    const after = queue(
      [order("o1", [line("a", { status: "canceled" }), line("c")]), order("o3", [line("d")])],
      [order("o2", [line("b", { status: "served" })], { status: "completed" })],
    );
    const diff = diffQueues(before, after, "vi");
    expect(diff.added.sort()).toEqual(["c", "d"]);
    expect(diff.events).toEqual([
      expect.objectContaining({ kind: "line_canceled", table: "T-o1", label: "1 × Dish a-vi" }),
      expect.objectContaining({ kind: "ticket_closed", table: "T-o2", status: "completed" }),
    ]);
  });

  it("judges a group update by the authoritative read", () => {
    const fresh = queue([order("o1", [line("a", { status: "preparing" }), line("b"), line("c", { status: "ready" })])]);
    const requested = new Map([
      ["a", "preparing"],
      ["b", "preparing"],
      ["c", "preparing"],
    ] as const);
    const outcome = groupOutcome(fresh, new Map(requested));
    expect(outcome.confirmed.map((value) => value.id)).toEqual(["a", "c"]);
    expect(outcome.remaining.map((value) => value.id)).toEqual(["b"]);
  });
  it("writes only lines that still have the state they were shown with", () => {
    const shown = [line("a"), line("b"), line("c")];
    const now = queue([order("o1", [line("a", { status: "ready" }), line("b")])]);
    expect(unchangedLines(now, shown).map((value) => value.id)).toEqual(["b"]);
  });
});
