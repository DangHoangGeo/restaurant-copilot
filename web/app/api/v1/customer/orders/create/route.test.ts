/** @jest-environment node */

const mockGuestAccess = jest.fn();
jest.mock("@/lib/server/guest-access", () => ({
  requireGuestAccess: (...args: unknown[]) => mockGuestAccess(...args),
}));

jest.mock("@/lib/server/customer-session", () => ({
  submitCustomerOrderRound: jest.fn(),
}));

const mockPartyLimit = jest.fn();
jest.mock("@/lib/server/rateLimit", () => ({
  RATE_LIMIT_CONFIGS: {
    GUEST_ADDRESS: { max: 120, window: "60s" },
    GUEST_PARTY: { max: 20, window: "60s" },
  },
  protectEndpoint: jest.fn().mockResolvedValue(null),
  rateLimitByKey: (...args: unknown[]) => mockPartyLimit(...args),
}));

jest.mock("@/lib/logger", () => ({
  logger: {
    error: jest.fn(),
    warn: jest.fn(),
  },
  startPerformanceTimer: jest.fn(),
  endPerformanceTimer: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@/lib/server/jobs", () => ({
  dispatchBackgroundJob: jest.fn(),
}));

import { NextRequest } from "next/server";
import { POST } from "./route";
import { logger } from "@/lib/logger";
import { submitCustomerOrderRound } from "@/lib/server/customer-session";
import { dispatchBackgroundJob } from "@/lib/server/jobs";

const mockedSubmit = jest.mocked(submitCustomerOrderRound);
const mockedDispatch = jest.mocked(dispatchBackgroundJob);
const mockedLogger = jest.mocked(logger);

describe("POST /api/v1/customer/orders/create", () => {
  const restaurantId = "55555555-5555-4555-8555-555555555555";
  const sessionId = "11111111-1111-4111-8111-111111111111";
  const submissionId = "99999999-9999-4999-8999-999999999999";
  const dish = "77777777-7777-4777-8777-777777777777";

  beforeEach(() => {
    jest.clearAllMocks();
    mockGuestAccess.mockReturnValue(null);
    mockPartyLimit.mockResolvedValue(null);
    mockedDispatch.mockResolvedValue({ status: "skipped", reason: "test" });
  });

  const recorded = (overrides: Partial<Awaited<ReturnType<typeof submitCustomerOrderRound>>> = {}) => ({
    order_id: "order-1",
    total_amount: 1000,
    updated_at: "2026-12-18T00:01:00.000Z",
    submission_id: submissionId,
    replayed: false,
    line_count: 1,
    item_quantity: 1,
    ...overrides,
  });

  const orderRequest = (body: Record<string, unknown> = { submissionId }) =>
    new NextRequest("https://example.com/api/v1/customer/orders/create", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "example.com",
        origin: "https://example.com",
      },
      body: JSON.stringify({
        restaurantId,
        sessionId,
        items: [{ menuItemId: dish, quantity: 1 }],
        ...body,
      }),
    });

  it("limits each guest session, not the shared restaurant network", async () => {
    mockPartyLimit.mockResolvedValueOnce(new Response("limited", { status: 429 }));
    const response = await POST(orderRequest());
    expect(response.status).toBe(429);
    expect(mockPartyLimit).toHaveBeenCalledWith(
      `${restaurantId}:${sessionId}`,
      { max: 20, window: "60s" },
      "customer-orders-create-session",
    );
    expect(mockedSubmit).not.toHaveBeenCalled();
  });

  it("does not spend a party's budget on requests without its guest proof", async () => {
    mockGuestAccess.mockReturnValueOnce(new Response("denied", { status: 403 }));
    const response = await POST(orderRequest());
    expect(response.status).toBe(403);
    expect(mockPartyLimit).not.toHaveBeenCalled();
    expect(mockedSubmit).not.toHaveBeenCalled();
  });

  it("records the send under the guest's submission ID with the canonical item payload", async () => {
    mockedSubmit.mockResolvedValue(recorded({ total_amount: 2450 }));

    const response = await POST(orderRequest({
      submissionId,
      items: [
        {
          menuItemId: "22222222-2222-4222-8222-222222222222",
          quantity: 2,
          notes: "No peanuts",
          menu_item_size_id: "33333333-3333-4333-8333-333333333333",
          topping_ids: ["44444444-4444-4444-8444-444444444444"],
        },
      ],
    }));

    expect(response.status).toBe(200);
    expect(mockedSubmit).toHaveBeenCalledWith({
      restaurantId,
      sessionId,
      submissionId,
      source: "guest",
      items: [
        {
          menu_item_id: "22222222-2222-4222-8222-222222222222",
          quantity: 2,
          notes: "No peanuts",
          menu_item_size_id: "33333333-3333-4333-8333-333333333333",
          topping_ids: ["44444444-4444-4444-8444-444444444444"],
        },
      ],
    });
    expect(await response.json()).toEqual({
      success: true,
      orderId: "order-1",
      totalAmount: 2450,
      submissionId,
      replayed: false,
    });
    expect(mockedDispatch).toHaveBeenCalledWith("receipt.confirmation", expect.objectContaining({ jobId: `${submissionId}-receipt` }));
    expect(mockedDispatch).toHaveBeenCalledWith("analytics.snapshot_rebuild", expect.objectContaining({ jobId: `${submissionId}-analytics` }));
  });

  it("answers a retry with the recorded result and the same job IDs", async () => {
    mockedSubmit.mockResolvedValue(recorded({ replayed: true }));

    const response = await POST(orderRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({ success: true, replayed: true, submissionId }));
    expect(mockedDispatch).toHaveBeenCalledWith("receipt.confirmation", expect.objectContaining({ jobId: `${submissionId}-receipt` }));
  });

  it("treats a send without a submission ID as a new send from an older build", async () => {
    mockedSubmit.mockResolvedValue(recorded());

    const response = await POST(orderRequest({}));

    expect(response.status).toBe(200);
    const call = mockedSubmit.mock.calls[0][0];
    expect(call.source).toBe("guest_legacy");
    expect(call.submissionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(mockedLogger.warn).toHaveBeenCalledWith(
      "orders-create-api",
      "Guest send without a submission ID",
      { requestId: expect.any(String), restaurantId },
      restaurantId,
    );
  });

  it("answers an unreadable body with 400 and writes nothing", async () => {
    const response = await POST(new NextRequest("https://example.com/api/v1/customer/orders/create", {
      method: "POST",
      headers: { "content-type": "application/json", host: "example.com", origin: "https://example.com" },
      body: '{"restaurantId":',
    }));
    expect(response.status).toBe(400);
    expect(mockedSubmit).not.toHaveBeenCalled();
    expect(mockedLogger.error).not.toHaveBeenCalled();
  });

  it("rejects a submission ID that is not a UUID", async () => {
    const response = await POST(orderRequest({ submissionId: "retry-1" }));
    expect(response.status).toBe(400);
    expect(mockedSubmit).not.toHaveBeenCalled();
  });

  it.each([
    ["CO404", 400, { success: false, error: "Invalid or expired session" }],
    ["CO410", 409, { success: false, code: "SESSION_CLOSED", error: "This table's order is closed" }],
    ["CO422", 409, { success: false, code: "SUBMISSION_CHANGED", error: "This send was already received with different contents" }],
  ])("maps database refusal %s to %i without dispatching jobs", async (code, status, body) => {
    mockedSubmit.mockRejectedValue({ code, message: "refused", details: null, hint: null });

    const response = await POST(orderRequest());

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(body);
    expect(mockedDispatch).not.toHaveBeenCalled();
    expect(mockedLogger.error).not.toHaveBeenCalled();
  });

  it("names dishes that can no longer be ordered so the guest keeps the rest", async () => {
    const soldOut = "88888888-8888-4888-8888-888888888888";
    mockedSubmit.mockRejectedValue({
      code: "CO409",
      message: "menu_items_unavailable",
      details: JSON.stringify([soldOut, "not-an-id"]),
      hint: null,
    });

    const response = await POST(orderRequest());

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      success: false,
      code: "ITEMS_UNAVAILABLE",
      error: "Some dishes can no longer be ordered",
      unavailableItemIds: [soldOut],
    });
    expect(mockedLogger.error).not.toHaveBeenCalled();
  });

  it("keeps an accepted send accepted when follow-up jobs cannot be dispatched", async () => {
    mockedSubmit.mockResolvedValue(recorded());
    mockedDispatch.mockRejectedValue(new Error("queue unavailable"));

    const response = await POST(orderRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({ success: true, replayed: false }));
    expect(mockedLogger.warn).toHaveBeenCalledWith(
      "orders-create-api",
      "Order side-effect dispatch failed",
      expect.objectContaining({ orderId: "order-1", submissionId, restaurantId }),
      restaurantId,
    );
  });

  it("logs only the error code when recording fails unexpectedly", async () => {
    mockedSubmit.mockRejectedValue({
      code: "42702",
      details: "It could refer to either a PL/pgSQL variable or a table column.",
      hint: null,
      message: 'column reference "total_amount" is ambiguous',
      status: 400,
    });

    const response = await POST(orderRequest());

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      success: false,
      error: "Failed to save order items",
    });
    expect(mockedLogger.error).toHaveBeenCalledWith(
      "orders-create-api",
      "Unexpected order creation failure",
      { requestId: expect.any(String), code: "42702" },
    );
  });
});
