/** @jest-environment node */

/** Real gate, permissions and writers against an in-memory order_items/orders table. */
type Row = {
  id: string;
  restaurant_id: string;
  status: string;
  order_id?: string;
};
const db: { orders: Row[]; order_items: Row[] } = {
  orders: [],
  order_items: [],
};
let updateError: { code: string } | null = null;

jest.mock("@/lib/supabaseAdmin", () => {
  const from = (table: "orders" | "order_items") => {
    const tests: Array<(row: Row) => boolean> = [];
    let patch: Partial<Row> | null = null;
    const value = (row: Row, field: string) =>
      field === "orders.status"
        ? db.orders.find((o) => o.id === row.order_id)?.status
        : row[field as keyof Row];
    const chain = {
      select: () => chain,
      update: (next: Partial<Row>) => ((patch = next), chain),
      eq: (field: string, expected: unknown) => (
        tests.push((row) => value(row, field) === expected), chain
      ),
      in: (field: string, list: unknown[]) => (
        tests.push((row) => list.includes(value(row, field))), chain
      ),
      then: (resolve: (r: unknown) => unknown) => {
        if (patch && updateError)
          return resolve({ data: null, error: updateError });
        const rows = db[table].filter((row) =>
          tests.every((test) => test(row)),
        );
        if (patch) rows.forEach((row) => Object.assign(row, patch));
        return resolve({ data: rows.map(({ id }) => ({ id })), error: null });
      },
    };
    return chain;
  };
  return { supabaseAdmin: { from } };
});
jest.mock("@/lib/server/getUserFromRequest", () => ({
  getUserFromRequest: jest.fn(),
}));
jest.mock("@/lib/logger", () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
}));

import { NextRequest } from "next/server";
import { PATCH as moveLines } from "./queue/lines/route";
import { PATCH as moveOne } from "./order-items/[itemId]/status/route";
import { PATCH as endTicket } from "./[orderId]/status/route";
import {
  getUserFromRequest,
  type AuthUser,
} from "@/lib/server/getUserFromRequest";
import { __resetRateLimitMemoryStore } from "@/lib/server/rateLimit";

const id = (n: number) =>
  `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const [UENO, KANDA, OPEN, CLOSED, FOREIGN] = [
  id(1),
  id(2),
  id(11),
  id(12),
  id(13),
];
const [A, B, C, LATE, OTHER] = [id(21), id(22), id(23), id(24), id(25)];
const signIn = (overrides: Partial<AuthUser> | null = {}) =>
  jest.mocked(getUserFromRequest).mockResolvedValue(
    overrides &&
      ({
        userId: "u1",
        restaurantId: UENO,
        role: "server",
        organization: null,
        ...overrides,
      } as AuthUser),
  );
const request = (body: unknown) =>
  new NextRequest("https://pilot.example/api", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
const status = (lineId: string) =>
  db.order_items.find((row) => row.id === lineId)?.status;
const move = (body: object) =>
  moveLines(request({ branch_id: UENO, to: "preparing", ...body }));
const one = (lineId: string, body: unknown) =>
  moveOne(request(body), { params: Promise.resolve({ itemId: lineId }) });
const end = (orderId: string, body: unknown) =>
  endTicket(request(body), { params: Promise.resolve({ orderId }) });

beforeEach(() => {
  __resetRateLimitMemoryStore();
  updateError = null;
  signIn();
  db.orders = [
    { id: OPEN, restaurant_id: UENO, status: "serving" },
    { id: CLOSED, restaurant_id: UENO, status: "completed" },
    { id: FOREIGN, restaurant_id: KANDA, status: "serving" },
  ];
  db.order_items = [
    { id: A, restaurant_id: UENO, order_id: OPEN, status: "new" },
    { id: B, restaurant_id: UENO, order_id: OPEN, status: "ready" },
    { id: C, restaurant_id: UENO, order_id: OPEN, status: "canceled" },
    { id: LATE, restaurant_id: UENO, order_id: CLOSED, status: "new" },
    { id: OTHER, restaurant_id: KANDA, order_id: FOREIGN, status: "new" },
  ];
});

describe("staff order writers", () => {
  it("moves only the lines still at the step the screen showed", async () => {
    const lines = [A, B, C, LATE, OTHER].map((lineId) => ({
      id: lineId,
      from: "new",
    }));
    const response = await move({ lines });
    expect(await response.json()).toEqual({
      success: true,
      data: { moved: [A] },
    });
    expect([A, B, C, LATE, OTHER].map(status)).toEqual([
      "preparing",
      "ready",
      "canceled",
      "new",
      "new",
    ]);
  });

  it("never moves a dish backwards or to an invented step", async () => {
    expect(
      await (await move({ lines: [{ id: B, from: "ready" }] })).json(),
    ).toMatchObject({ data: { moved: [] } });
    expect(
      (await move({ to: "ordered", lines: [{ id: A, from: "new" }] })).status,
    ).toBe(400);
    expect(
      (await move({ to: "new", lines: [{ id: B, from: "ready" }] })).status,
    ).toBe(400);
    expect((await one(A, { status: "ordered" })).status).toBe(400);
    expect((await one(B, { status: "preparing" })).status).toBe(409);
    expect(
      (await one(B, { status: "served", expected: "preparing" })).status,
    ).toBe(409);
    expect(status(B)).toBe("ready");
    expect((await one(B, { status: "served", expected: "ready" })).status).toBe(
      200,
    );
    expect(status(B)).toBe("served");
  });

  it("refuses another branch, a stale tab, a signed-out actor and a role without orders", async () => {
    expect((await one(OTHER, { status: "preparing" })).status).toBe(409);
    expect((await end(FOREIGN, { status: "canceled" })).status).toBe(409);
    signIn({ restaurantId: KANDA });
    expect((await move({ lines: [{ id: A, from: "new" }] })).status).toBe(409);
    for (const [actor, expected] of [
      [null, 401],
      [{ role: "chef" }, 403],
      [
        {
          role: "owner",
          organization: {
            organizationId: "o",
            role: "accountant_readonly",
            accessibleRestaurantIds: [UENO],
            permissionOverrides: {},
          },
        },
        403,
      ],
    ] as const) {
      signIn(actor as Partial<AuthUser> | null);
      expect((await move({ lines: [{ id: A, from: "new" }] })).status).toBe(
        expected,
      );
      expect((await one(A, { status: "preparing" })).status).toBe(expected);
      expect((await end(OPEN, { status: "completed" })).status).toBe(expected);
    }
    expect([A, OTHER].map(status)).toEqual(["new", "new"]);
    expect(db.orders.map((row) => row.status)).toEqual([
      "serving",
      "completed",
      "serving",
    ]);
  });

  it("ends an open ticket once and reports a stale bill as a conflict", async () => {
    updateError = { code: "CO412" };
    expect((await end(OPEN, { status: "completed" })).status).toBe(409);
    updateError = null;
    expect((await end(OPEN, { status: "serving" })).status).toBe(400);
    expect((await end(OPEN, { status: "completed" })).status).toBe(200);
    expect((await end(OPEN, { status: "canceled" })).status).toBe(409);
    expect(db.orders[0].status).toBe("completed");
  });

  it("limits each person, not the shared restaurant network", async () => {
    const act = () => move({ lines: [{ id: A, from: "new" }] });
    for (let n = 0; n < 120; n += 1) expect((await act()).status).toBe(200);
    expect((await act()).status).toBe(429);
    signIn({ userId: "u2" });
    expect((await act()).status).toBe(200);
  });
});
