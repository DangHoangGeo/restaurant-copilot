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
const mockProtect = jest.fn();
const mockAccountLimit = jest.fn();
jest.mock("@/lib/server/rateLimit", () => ({
  protectEndpoint: (...args: unknown[]) => mockProtect(...args),
  rateLimitByKey: (...args: unknown[]) => mockAccountLimit(...args),
  RATE_LIMIT_CONFIGS: { AUTH: { max: 10, window: "15m" }, AUTH_ADDRESS: { max: 60, window: "15m" } },
}));

function login() {
  return POST(new NextRequest("https://example.invalid/api/v1/auth/login", {
    method: "POST",
    headers: { referer: "https://example.invalid/vi/login" },
    body: JSON.stringify({ email: "admin@example.invalid", password: "test", captchaToken: "test" }),
  }));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockProtect.mockResolvedValue(null);
  mockAccountLimit.mockResolvedValue(null);
});

test("limits sign-in per account, with only a ceiling per address", async () => {
  mockAccountLimit.mockResolvedValueOnce(new Response("limited", { status: 429 }));
  const response = await login();
  expect(response.status).toBe(429);
  expect(mockProtect).toHaveBeenCalledWith(
    expect.anything(), { max: 60, window: "15m" }, "auth-login",
  );
  expect(mockAccountLimit).toHaveBeenCalledWith(
    "admin@example.invalid", { max: 10, window: "15m" }, "auth-login-account",
  );
  expect(mockAdmin).not.toHaveBeenCalled();
});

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

describe("a company that is not open yet", () => {
  const rows: Record<string, unknown> = {};
  const query = (table: string) => {
    const chain: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows[table] ?? null }).then(resolve),
    };
    for (const method of ["select", "eq"]) chain[method] = () => chain;
    for (const method of ["single", "maybeSingle"]) chain[method] = async () => ({ data: rows[table] ?? null });
    return chain;
  };
  const restaurant = { subdomain: "pho", default_language: "ja", is_verified: false, is_active: false, suspended_at: null };

  test.each([
    [restaurant, "pending", "pending"],
    [restaurant, "rejected", "rejected"],
    [{ ...restaurant, suspended_at: "2026-12-01" }, "approved", "suspended"],
  ])("%# reports the stored status in the language of the page", async (shop, approval_status, reason) => {
    const { supabaseAdmin } = jest.requireMock("@/lib/supabaseAdmin");
    const original = supabaseAdmin.from;
    supabaseAdmin.from = query;
    rows.users = [{ restaurant_id: "shop", role: "owner", two_factor_enabled: false }];
    rows.restaurants = shop;
    rows.organization_restaurants = { owner_organizations: { public_subdomain: "pho", approval_status } };
    try {
      const response = await login();
      expect(response.status).toBe(403);
      expect((await response.json()).redirectUrl).toMatch(new RegExp(`/vi/pending-approval\\?reason=${reason}$`));
      expect(createClient).not.toHaveBeenCalled();
    } finally {
      supabaseAdmin.from = original;
    }
  });
});
