/** @jest-environment node */
import { NextRequest } from "next/server";
import { POST } from "./route";

const mockReset = jest.fn();
jest.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { resetPasswordForEmail: mockReset } }),
}));
jest.mock("@/lib/logger", () => ({ logEvent: jest.fn() }));
jest.mock("@/lib/utils/captcha", () => ({
  verifyRecaptchaToken: async () => true,
}));
jest.mock("@/lib/server/rateLimit", () => ({
  protectEndpoint: async () => null,
  RATE_LIMIT_CONFIGS: {},
}));

const ask = (body: Record<string, unknown>) =>
  POST(
    new NextRequest("https://example.invalid/api/v1/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({
        email: "owner@example.invalid",
        captchaToken: "ok",
        ...body,
      }),
    }),
  );

beforeEach(() => {
  mockReset.mockReset().mockResolvedValue({ error: null });
  process.env.NEXT_PUBLIC_APP_URL = "https://example.invalid";
});

test.each([
  ["ja", "ja"],
  ["../evil", "en"],
  [undefined, "en"],
])(
  "sends %s to an existing page to choose a new password",
  async (locale, expected) => {
    expect((await ask({ locale })).status).toBe(200);
    expect(mockReset).toHaveBeenCalledWith("owner@example.invalid", {
      redirectTo: `https://example.invalid/${expected}/account/update-password`,
    });
  },
);

test("answers the same way when the account does not exist", async () => {
  mockReset.mockResolvedValue({ error: { message: "User not found" } });
  const known = await (await ask({ locale: "vi" })).json();
  mockReset.mockResolvedValue({ error: null });
  expect(await (await ask({ locale: "vi" })).json()).toEqual(known);
});
