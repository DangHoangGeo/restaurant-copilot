/** @jest-environment node */
import { NextRequest } from "next/server";
import { POST } from "./route";
import { createClient } from "@/lib/supabase/server";
import { createPasswordVerifierClient } from "@/lib/server/auth/password-verifier";

jest.mock("@/lib/server/rateLimit", () => ({
  protectEndpoint: async () => null, RATE_LIMIT_CONFIGS: { AUTH: {} },
}));
jest.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));
jest.mock("@/lib/supabase/server", () => ({ createClient: jest.fn() }));
jest.mock("@/lib/server/auth/password-verifier", () => ({ createPasswordVerifierClient: jest.fn() }));
jest.mock("@/lib/server/auth/two-factor-challenge", () => ({
  clearPendingTwoFactorSessionCookie: jest.fn(),
  readPendingTwoFactorSession: async () => ({
    platformFactorId: "approved", userId: "operator", accessToken: "password-only",
    refreshToken: "initial", redirectUrl: "/vi/platform",
  }),
}));

const challenge = jest.fn();
const access = jest.fn();
const persist = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  challenge.mockResolvedValue({ data: { access_token: "verified", refresh_token: "rotated" } });
  access.mockResolvedValue({ data: true });
  persist.mockResolvedValue({ error: null });
  jest.mocked(createPasswordVerifierClient).mockReturnValue({
    auth: {
      setSession: async () => ({ data: { user: { id: "operator" } } }),
      mfa: { challengeAndVerify: challenge }, signOut: jest.fn(),
    },
    rpc: access,
  } as never);
  jest.mocked(createClient).mockResolvedValue({ auth: { setSession: persist } } as never);
});

function verify() {
  return POST(new NextRequest("https://example.invalid/api/v1/auth/two-factor/verify", {
    method: "POST", body: JSON.stringify({ code: "123456" }),
  }));
}

test("only persists upgraded tokens after a fresh platform check", async () => {
  expect((await verify()).status).toBe(200);
  expect(challenge).toHaveBeenCalledWith({ factorId: "approved", code: "123456" });
  expect(access).toHaveBeenCalledWith("check_is_platform_admin");
  expect(persist).toHaveBeenCalledTimes(1);
  expect(persist).toHaveBeenCalledWith({ access_token: "verified", refresh_token: "rotated" });
});

test("a rejected code cannot establish a password-only cookie", async () => {
  challenge.mockResolvedValueOnce({ error: new Error("denied") });
  expect((await verify()).status).toBe(401);
  expect(persist).not.toHaveBeenCalled();
});

test("deactivation during the challenge blocks access", async () => {
  access.mockResolvedValueOnce({ data: false });
  expect((await verify()).status).toBe(403);
  expect(persist).not.toHaveBeenCalled();
});
