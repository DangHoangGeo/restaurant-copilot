import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { NextRequest, NextResponse } from "next/server";
import speakeasy from "speakeasy";
import { createClient } from "@/lib/supabase/server";
import { verifyUserPassword } from "@/lib/server/auth/password-verifier";
import { protectEndpoint, RATE_LIMIT_CONFIGS } from "@/lib/server/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const protectionError = await protectEndpoint(
      req,
      RATE_LIMIT_CONFIGS.AUTH,
      "auth-two-factor-disable",
    );
    if (protectionError) return protectionError;

    const { password, code } = await req.json();

    if (!password || !code) {
      return NextResponse.json({ error: "Password and verification code are required" }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!user.email) {
      return NextResponse.json({ error: "User email is required" }, { status: 400 });
    }

    const passwordVerified = await verifyUserPassword({
      email: user.email,
      password,
    });

    if (!passwordVerified) {
      return NextResponse.json({ error: "Invalid password", code: "current_password_incorrect" }, { status: 400 });
    }

    // Get user's 2FA data
    const { data: userData, error: userError } = await supabaseAdmin
      .from("users")
      .select("two_factor_secret, two_factor_enabled")
      .eq("id", user.id)
      .single();

    if (userError) {
      return NextResponse.json({ error: "Failed to fetch user data" }, { status: 500 });
    }

    if (!userData.two_factor_enabled) {
      return NextResponse.json({ error: "Two-factor authentication is not enabled" }, { status: 400 });
    }

    // Verify the 2FA code
    const verified = speakeasy.totp.verify({
      secret: userData.two_factor_secret,
      encoding: "base32",
      token: code,
      window: 2, // Allow 2 time windows for clock drift
    });

    if (!verified) {
      return NextResponse.json({ error: "Invalid verification code", code: "code_incorrect" }, { status: 400 });
    }

    // Disable 2FA
    const { error: updateError } = await supabaseAdmin
      .from("users")
      .update({ 
        two_factor_enabled: false,
        two_factor_secret: null
      })
      .eq("id", user.id);

    if (updateError) {
      return NextResponse.json({ error: "Failed to disable two-factor authentication" }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: "Two-factor authentication disabled successfully" });

  } catch (error) {
    console.error("2FA disable error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
