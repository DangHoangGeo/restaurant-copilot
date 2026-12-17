/** @jest-environment node */
import { NextRequest } from "next/server";
import { POST as register } from "@/app/api/v1/auth/register/route";
import { POST as submit } from "@/app/api/v1/customer/orders/create/route";
import { POST as ingest } from "@/app/api/v1/internal/logs/route";
import { clientLogger } from "./client-logger";
import { logger } from "./logger";
import { verifyRecaptchaToken } from "./utils/captcha";

jest.mock("@/lib/server/guest-access", () => ({ requireGuestAccess: () => null }));

jest.mock("./supabaseAdmin", () => ({
  supabaseAdmin: {
    from: (table: string) =>
      table === "logs" ? { insert: mockInsert } : mockQuery,
    auth: {
      admin: {
        createUser: async () => ({ data: { user: { id: "owner" } } }),
        updateUserById: async () => ({ error: null }),
      },
    },
  },
}));
jest.mock("./server/getUserFromRequest", () => ({
  getUserFromRequest: async () => null,
}));
jest.mock("./server/organizations/service", () => ({
  bootstrapOrganizationForRestaurant: async () => true,
}));
jest.mock("./server/customer-session", () => ({}));
jest.mock("./server/jobs", () => ({}));
jest.mock("./server/rateLimit", () => ({
  protectEndpoint: async () => null,
  RATE_LIMIT_CONFIGS: {},
}));
jest.mock("./utils/captcha", () => ({
  verifyRecaptchaToken: jest.fn(),
}));

const mockInsert = jest.fn();
const mockQuery = {
  select: jest.fn().mockReturnThis(),
  or: jest.fn().mockReturnThis(),
  eq: jest.fn().mockReturnThis(),
  insert: jest.fn().mockReturnThis(),
  maybeSingle: async () => ({ data: null, error: null }),
  single: async () => ({
    data: { id: "55555555-5555-4555-8555-555555555555" },
  }),
};
const body = {
  name: "Restaurant",
  email: "PRIVATE-contact@example.com",
  password: "PRIVATE-pass123",
  captchaToken: "PRIVATE-captcha",
  defaultLanguage: "vi",
  policyAgreement: true,
  subdomain: "test-shop",
  sessionId: "PRIVATE-session",
  items: [{ notes: "PRIVATE-notes" }],
};
function request(data: unknown) {
  return new NextRequest("https://example.com", {
    method: "POST",
    body: JSON.stringify(data),
  });
}
beforeEach(() => {
  jest.replaceProperty(process, "env", {
    ...process.env,
    NODE_ENV: "development",
  });
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
  mockInsert.mockReset().mockResolvedValue({ error: null });
  jest
    .mocked(verifyRecaptchaToken)
    .mockRejectedValue(new Error("PRIVATE-provider"));
});
afterEach(() => jest.restoreAllMocks());

function checkOutputs() {
  const events = [
    mockInsert.mock.calls,
    jest.mocked(console.error).mock.calls,
    jest.mocked(console.log).mock.calls,
  ];
  expect(
    JSON.stringify(events, (_, v) => (v instanceof Error ? v.message : v)),
  ).not.toContain("PRIVATE");
}

it("keeps registration failures useful without credentials or provider messages", async () => {
  const response = await register(request(body));
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Internal Server Error" });
  checkOutputs();
  expect(mockInsert.mock.calls[0][0][0]).toMatchObject({
    message: "Registration failed",
    metadata: { requestId: expect.any(String) },
  });
});

it("keeps cart validation details out of logs", async () => {
  expect((await submit(request(body))).status).toBe(400);
  checkOutputs();
  expect(mockInsert.mock.calls[0][0][0]).toMatchObject({
    message: "Order validation failed",
    metadata: { requestId: expect.any(String) },
  });
});

it("filters nested data before development, database and fallback logging", async () => {
  mockInsert.mockRejectedValueOnce(new Error("PRIVATE-write"));
  await logger.error("orders-create-api", "Order validation failed", {
    body,
    error: { cause: body },
  });
  checkOutputs();
  expect(console.error).toHaveBeenCalledTimes(2);
});

it("does not forward client query strings or allow raw client events back into logs", async () => {
  const send = jest
    .spyOn(global, "fetch")
    .mockRejectedValue(new Error("PRIVATE-network"));
  const endpoint = "/api/v1/customer/orders?sessionId=PRIVATE-session";
  await clientLogger.apiResponse({ endpoint, status: 400, durationMs: 4 });
  expect(send).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(send.mock.calls)).not.toContain("PRIVATE");
  await ingest(
    request({
      endpoint,
      level: "ERROR",
      message: "PRIVATE-contact",
      metadata: body,
    }),
  );
  checkOutputs();
});

it("preserves the pending approval redirect and safe audit context", async () => {
  jest.mocked(verifyRecaptchaToken).mockResolvedValueOnce(true);
  const response = await register(request(body));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    success: true,
    redirect:
      "/vi/signup/pending-approval?org=test-shop&plan=starter&billing=monthly",
  });
  checkOutputs();
  expect(mockInsert.mock.calls[0][0][0].metadata).toMatchObject({
    requestId: expect.any(String),
    restaurantId: "55555555-5555-4555-8555-555555555555",
  });
});

it("handles a returned database error without echoing the rejected entry", async () => {
  mockInsert.mockResolvedValueOnce({ error: { message: "PRIVATE-write" } });
  await logger.info("test", "Registration failed", { body });
  expect(console.error).toHaveBeenCalledWith(
    "Failed to persist log event",
    "INFO",
    undefined,
  );
  checkOutputs();
});
