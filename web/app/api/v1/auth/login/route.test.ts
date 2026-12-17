/** @jest-environment node */
import { NextRequest } from "next/server";
import { POST } from "./route";
import { createClient } from "@/lib/supabase/server";
import { createPendingTwoFactorSessionToken } from "@/lib/server/auth/two-factor-challenge";

const mockSignOut = jest.fn();
const mockAdmin = jest.fn();
jest.mock("@/lib/server/auth/password-verifier", () => ({
  createPasswordVerifierClient: () => ({
    auth: {
      signOut: mockSignOut,
      signInWithPassword: async () => ({
        data: {
          user: { id: "operator", factors: [{ id: "approved", status: "verified", factor_type: "totp" }] },
          session: { access_token: "first", refresh_token: "refresh" },
        },
      }),
    },
  }),
}));
jest.mock("@/lib/server/auth/two-factor-challenge", () => ({
  createPendingTwoFactorSessionToken: jest.fn().mockResolvedValue("challenge"),
  setPendingTwoFactorSessionCookie: jest.fn(),
}));
jest.mock("@/lib/supabase/server", () => ({ createClient: jest.fn() }));
jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: { from: () => ({
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), maybeSingle: mockAdmin,
  }) },
}));
jest.mock("@/lib/logger", () => ({ logEvent: jest.fn() }));
jest.mock("@/lib/server/organizations/root-dashboard", () => ({}));
jest.mock("@/lib/utils/captcha", () => ({ verifyRecaptchaToken: async () => true }));
jest.mock("@/lib/server/rateLimit", () => ({
  protectEndpoint: async () => null, RATE_LIMIT_CONFIGS: { AUTH: {} },
}));

function login() {
  return POST(new NextRequest("https://example.invalid/api/v1/auth/login", {
    method: "POST",
    headers: { referer: "https://example.invalid/vi/login" },
    body: JSON.stringify({ email: "admin@example.invalid", password: "test", captchaToken: "test" }),
  }));
}

beforeEach(() => { jest.clearAllMocks(); });

test("a password does not establish a platform session", async () => {
  mockAdmin.mockResolvedValueOnce({ data: { mfa_factor_id: "approved" } });
  const response = await login();
  expect(await response.json()).toEqual({ twoFactorRequired: true, redirectUrl: "/vi/two-factor" });
  expect(createPendingTwoFactorSessionToken).toHaveBeenCalledWith(
    expect.objectContaining({ platformFactorId: "approved", userId: "operator" }),
  );
  expect(createClient).not.toHaveBeenCalled();
});

test.each([null, "different"])("unapproved factor %s cannot start a challenge", async factor => {
  mockAdmin.mockResolvedValueOnce({ data: { mfa_factor_id: factor } });
  expect((await login()).status).toBe(403);
  expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });
  expect(createPendingTwoFactorSessionToken).not.toHaveBeenCalled();
  expect(createClient).not.toHaveBeenCalled();
});
