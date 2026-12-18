import {
  classifyOrderResponse,
  newSubmissionId,
  sendOrderRound,
  type OrderSendResponse,
} from "./order-submission";

const noWait = () => Promise.resolve();

describe("classifyOrderResponse", () => {
  it.each<[OrderSendResponse | null, string]>([
    [{ status: 200, body: { success: true, replayed: false } }, "accepted"],
    [{ status: 409, body: { code: "SESSION_CLOSED" } }, "closed"],
    [{ status: 409, body: { code: "SUBMISSION_CHANGED" } }, "changed"],
    [{ status: 429, body: null }, "refused"],
    [{ status: 403, body: { error: "Join this table first" } }, "refused"],
    [{ status: 400, body: { success: false } }, "refused"],
    [{ status: 500, body: { success: false } }, "unknown"],
    [{ status: 502, body: null }, "unknown"],
    [{ status: 200, body: null }, "unknown"],
    [null, "unknown"],
  ])("classifies %j as %s", (response, kind) => {
    expect(classifyOrderResponse(response).kind).toBe(kind);
  });

  it("reports a replayed send as accepted", () => {
    expect(classifyOrderResponse({ status: 200, body: { success: true, replayed: true } })).toEqual({
      kind: "accepted",
      replayed: true,
    });
  });

  it("keeps the unavailable dish IDs", () => {
    const id = "88888888-8888-4888-8888-888888888888";
    expect(
      classifyOrderResponse({
        status: 409,
        body: { code: "ITEMS_UNAVAILABLE", unavailableItemIds: [id] },
      }),
    ).toEqual({ kind: "unavailable", itemIds: [id] });
  });
});

describe("sendOrderRound", () => {
  it("retries a lost answer and stops at the recorded result", async () => {
    const attempt = jest
      .fn<Promise<OrderSendResponse>, []>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ status: 200, body: { success: true, replayed: true } });

    await expect(sendOrderRound(attempt, [1, 1], noWait)).resolves.toEqual({
      kind: "accepted",
      replayed: true,
    });
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("does not retry a definite refusal", async () => {
    const attempt = jest
      .fn<Promise<OrderSendResponse>, []>()
      .mockResolvedValue({ status: 409, body: { code: "SESSION_CLOSED" } });

    await expect(sendOrderRound(attempt, [1, 1], noWait)).resolves.toEqual({ kind: "closed" });
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("reports unknown after the last retry", async () => {
    const attempt = jest
      .fn<Promise<OrderSendResponse>, []>()
      .mockResolvedValue({ status: 503, body: null });

    await expect(sendOrderRound(attempt, [1, 1], noWait)).resolves.toEqual({ kind: "unknown" });
    expect(attempt).toHaveBeenCalledTimes(3);
  });
});

describe("newSubmissionId", () => {
  const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it("returns a version 4 UUID", () => {
    expect(newSubmissionId()).toMatch(v4);
  });

  it("works where randomUUID is unavailable", () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const ids = new Set(Array.from({ length: 20 }, newSubmissionId));
      expect(ids.size).toBe(20);
      ids.forEach((id) => expect(id).toMatch(v4));
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: original, configurable: true });
    }
  });
});
