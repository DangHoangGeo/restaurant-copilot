/** @jest-environment node */

jest.mock("@/lib/server/rateLimit", () => ({
  RATE_LIMIT_CONFIGS: { MUTATION: { max: 100, window: "60s" }, QUERY: { max: 100, window: "60s" } },
  protectEndpoint: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/lib/server/getUserFromRequest", () => ({ getUserFromRequest: jest.fn() }));
jest.mock("@/lib/server/apiError", () => ({
  createApiSuccess: (data: unknown) => ({ success: true, data }),
  handleApiError: jest.fn(async () => new Response(JSON.stringify({ success: false }), { status: 500 })),
}));
const single = jest.fn();
const rpc = jest.fn(() => ({ single }));
jest.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { rpc: (...args: unknown[]) => rpc(...(args as [])) } }));

import { NextRequest } from "next/server";
import { POST } from "./route";
import { getUserFromRequest, type AuthUser } from "@/lib/server/getUserFromRequest";

const getUser = jest.mocked(getUserFromRequest);
const TABLE = "11111111-1111-4111-8111-111111111111";
const DISH = "22222222-2222-4222-8222-222222222222";
const EGG = "33333333-3333-4333-8333-333333333333";

describe("POST /api/v1/owner/orders", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getUser.mockResolvedValue({ userId: "u1", restaurantId: "ueno", role: "manager" } as AuthUser);
    single.mockResolvedValue({ data: { order_id: "o1", total_amount: 1000, created_at: "2026-12-21T10:00:00Z" }, error: null });
  });

  it("passes the dishes to create_order as a JSON array, not a string", async () => {
    const items = [{ menu_item_id: DISH, quantity: 1, notes: "ネギ抜き", topping_ids: [EGG] }];
    const response = await POST(
      new NextRequest("https://pilot.example/api/v1/owner/orders", {
        method: "POST",
        body: JSON.stringify({ table_id: TABLE, guest_count: 2, order_items: items }),
      }),
    );
    expect(response.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("create_order", {
      p_restaurant_id: "ueno",
      p_table_id: TABLE,
      p_guest_count: 2,
      p_items: items,
    });
  });
});
