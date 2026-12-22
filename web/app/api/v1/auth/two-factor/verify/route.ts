import { NextRequest, NextResponse } from "next/server";
import { createPasswordVerifierClient } from "@/lib/server/auth/password-verifier";
import speakeasy from "speakeasy";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { createClient } from "@/lib/supabase/server";
import {
  clearPendingTwoFactorSessionCookie,
  readPendingTwoFactorSession,
} from "@/lib/server/auth/two-factor-challenge";
import { protectEndpoint, RATE_LIMIT_CONFIGS } from "@/lib/server/rateLimit";

export async function POST(req: NextRequest) {
  const protectionError = await protectEndpoint(
    req,
    RATE_LIMIT_CONFIGS.AUTH,
    "auth-two-factor-verify",
  );
  if (protectionError) return protectionError;

  try {
    const { code } = await req.json();
    if (!code || typeof code !== "string") {
      return new Response("Verification code is required", { status: 400 });
    }

    const pendingSession = await readPendingTwoFactorSession();
    if (!pendingSession) {
      return new Response("Two-factor session expired", { status: 401 });
    }

    let tokens = {
      access_token: pendingSession.accessToken,
      refresh_token: pendingSession.refreshToken,
    };
    if (pendingSession.platformFactorId) {
      // Keep the password-only session out of the browser cookie store.
      const verifier = createPasswordVerifierClient();
      const initial = await verifier.auth.setSession(tokens);
      if (initial.error || initial.data.user?.id !== pendingSession.userId) {
        return new Response("Invalid session", { status: 401 });
      }
      const { data, error } = await verifier.auth.mfa.challengeAndVerify({
        factorId: pendingSession.platformFactorId, code,
      });
      if (error || !data) return new Response("Invalid code", { status: 401 });
      const access = await verifier.rpc("check_is_platform_admin");
      if (access.error || access.data !== true) {
        await verifier.auth.signOut({ scope: "local" });
        return new Response("Access denied", { status: 403 });
      }
      tokens = { access_token: data.access_token, refresh_token: data.refresh_token };
    } else {
      const { data: user, error } = await supabaseAdmin
        .from("users")
        .select("two_factor_secret, two_factor_enabled")
        .eq("id", pendingSession.userId)
        .single();
      if (error || !user?.two_factor_enabled || !user.two_factor_secret) {
        return new Response("Two-factor not configured", { status: 400 });
      }

      const verified = speakeasy.totp.verify({
        secret: user.two_factor_secret,
        encoding: "base32",
        token: code,
        window: 2,
      });

      if (!verified) {
        return new Response("Invalid code", { status: 401 });
      }
    }

    const supabase = await createClient();
    const { error: sessionError } = await supabase.auth.setSession(tokens);

    if (sessionError) {
      return new Response("Failed to establish session", { status: 500 });
    }

    const response = NextResponse.json({
      success: true,
      redirectUrl: pendingSession.redirectUrl,
    });
    clearPendingTwoFactorSessionCookie(response);
    return response;
  } catch {
    return new Response("Invalid token", { status: 401 });
  }
}
