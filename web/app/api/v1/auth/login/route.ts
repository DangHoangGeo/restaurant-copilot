import { NextRequest, NextResponse } from "next/server";
import { logEvent } from "@/lib/logger";
import { localeFromPathname } from "@/i18n/locale-from-path";
import type { AppLocale } from "@/i18n/locales";
import { approvalReason } from "@/lib/server/auth/approval-page";
import {
  buildBranchDashboardUrl,
  buildRootControlUrl,
  getRootDashboardAccess,
} from "@/lib/server/organizations/root-dashboard";
import { createClient } from "@/lib/supabase/server";
import { createPasswordVerifierClient } from "@/lib/server/auth/password-verifier";
import {
  createPendingTwoFactorSessionToken,
  setPendingTwoFactorSessionCookie,
} from "@/lib/server/auth/two-factor-challenge";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { verifyRecaptchaToken } from "@/lib/utils/captcha";
import {
  protectEndpoint,
  rateLimitByKey,
  RATE_LIMIT_CONFIGS,
} from "@/lib/server/rateLimit";

/** The language of the page the person signed in from, when it names one. */
function pageLocale(req: NextRequest): AppLocale | null {
  const referer = req.headers.get("referer");
  if (!referer) return null;
  try {
    return localeFromPathname(new URL(referer).pathname);
  } catch {
    return null;
  }
}

function buildPlatformRedirectUrl(req: NextRequest, locale: string): string {
  const isDevelopment = process.env.NEXT_PRIVATE_DEVELOPMENT === "true";
  const productionUrl = process.env.NEXT_PUBLIC_PRODUCTION_URL || "coorder.ai";
  const rootOrigin = isDevelopment
    ? req.nextUrl.origin
    : `https://${productionUrl}`;

  return `${rootOrigin}/${locale}/platform`;
}

async function persistSupabaseSession(params: {
  accessToken: string;
  refreshToken: string;
}): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.auth.setSession({
    access_token: params.accessToken,
    refresh_token: params.refreshToken,
  });

  return error?.message ?? null;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") || "unknown";
  try {
    const protectionError = await protectEndpoint(
      req,
      RATE_LIMIT_CONFIGS.AUTH_ADDRESS,
      "auth-login",
    );
    if (protectionError) {
      return protectionError;
    }

    const { email, password, captchaToken } = await req.json();

    const captchaValid =
      typeof captchaToken === "string" && captchaToken.length > 0
        ? await verifyRecaptchaToken(captchaToken)
        : false;
    if (!captchaValid) {
      return new Response("Invalid CAPTCHA", { status: 400 });
    }

    // Staff share the restaurant network at shift start, so each account has
    // its own attempt limit. Checked after CAPTCHA so others cannot cheaply
    // use up an account's attempts.
    const accountLimited = await rateLimitByKey(
      typeof email === "string" ? email.trim().toLowerCase() : "",
      RATE_LIMIT_CONFIGS.AUTH,
      "auth-login-account",
    );
    if (accountLimited) {
      return accountLimited;
    }
    const loginClient = createPasswordVerifierClient();
    // Authenticate without writing Supabase cookies until approval and 2FA checks pass.
    const { data, error: authError } = await loginClient.auth.signInWithPassword({
      email,
      password,
    });

    if (authError) {
      await logEvent({
        level: "ERROR",
        endpoint: "/api/v1/auth/login",
        message: `Authentication failed: ${authError.message}`,
        metadata: { ip },
      });
      return new Response(authError.message, { status: 401 });
    }

    if (!data.user) {
      await logEvent({
        level: "ERROR",
        endpoint: "/api/v1/auth/login",
        message: "Authentication successful but no user data returned.",
        metadata: { ip },
      });
      return new Response("Authentication failed: No user data", {
        status: 401,
      });
    }

    const { data: platformAdmin, error: platformAdminError } =
      await supabaseAdmin
        .from("platform_admins")
        .select("id, mfa_factor_id")
        .eq("user_id", data.user.id)
        .eq("is_active", true)
        .maybeSingle();

    if (platformAdminError) {
      return NextResponse.json({ error: "Access check unavailable" }, { status: 503 });
    }

    if (platformAdmin) {
      const factor = data.user.factors?.find((item) =>
        item.id === platformAdmin.mfa_factor_id &&
        item.factor_type === "totp" && item.status === "verified"
      );
      if (!factor || !data.session) {
        await loginClient.auth.signOut({ scope: "local" });
        return NextResponse.json({ error: "Verified platform authenticator required" }, { status: 403 });
      }
      const locale = pageLocale(req) ?? "en";
      const pending = await createPendingTwoFactorSessionToken({
        userId: data.user.id,
        restaurantId: null,
        platformFactorId: factor.id,
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        redirectUrl: buildPlatformRedirectUrl(req, locale),
      });
      const response = NextResponse.json({
        twoFactorRequired: true,
        redirectUrl: `/${locale}/two-factor`,
      });
      setPendingTwoFactorSessionCookie(response, pending);
      return response;
    }

    // Fetch user's restaurant_id and subdomain
    // 1. Get the user's restaurant_id - handle potential duplicates
    const { data: userRecords, error } = await supabaseAdmin
      .from("users")
      .select("restaurant_id, two_factor_enabled, role")
      .eq("id", data.user.id);

    if (error) {
      await logEvent({
        level: "ERROR",
        endpoint: "/api/v1/auth/login",
        message: `Failed to query user data: ${error.message}`,
        metadata: { ip, userId: data.user.id },
      });
      return new Response("Failed to retrieve user information", {
        status: 500,
      });
    }

    let userRecord;
    let restaurantId;

    if (!userRecords || userRecords.length === 0) {
      // User record not found in users table. Check auth metadata for fallback creation.
      await logEvent({
        level: "WARN",
        endpoint: "/api/v1/auth/login",
        message: "No user record found, checking auth metadata",
        metadata: { ip, userId: data.user.id },
      });

      {
        // Check if user has restaurant metadata from registration
        const authRestaurantId = data.user.app_metadata?.restaurant_id;
        const authRole = data.user.app_metadata?.role;

        if (authRestaurantId && authRole) {
          // Try to create the missing user record
          try {
            const { error: insertError } = await supabaseAdmin
              .from("users")
              .insert([
                {
                  id: data.user.id,
                  restaurant_id: authRestaurantId,
                  email: data.user.email,
                  name:
                    data.user.user_metadata?.name ||
                    data.user.email?.split("@")[0] ||
                    "User",
                  role: authRole,
                },
              ]);

            if (insertError) {
              // Check if it's a duplicate key constraint - if so, the record exists but our query had issues
              if (insertError.code === "23505") {
                // PostgreSQL unique constraint violation
                await logEvent({
                  level: "WARN",
                  endpoint: "/api/v1/auth/login",
                  message:
                    "User record already exists but query didn't find it, retrying query",
                  metadata: { ip, userId: data.user.id, authRestaurantId },
                });

                // Retry the query one more time
                const { data: retryUserRecords, error: retryError } =
                  await supabaseAdmin
                    .from("users")
                    .select("restaurant_id, two_factor_enabled, role")
                    .eq("id", data.user.id);

                if (
                  !retryError &&
                  retryUserRecords &&
                  retryUserRecords.length > 0
                ) {
                  userRecord = retryUserRecords[0];
                  restaurantId = userRecord?.restaurant_id;
                  await logEvent({
                    level: "INFO",
                    endpoint: "/api/v1/auth/login",
                    message: "Successfully found user record on retry",
                    metadata: { ip, userId: data.user.id },
                  });
                }
              } else {
                await logEvent({
                  level: "ERROR",
                  endpoint: "/api/v1/auth/login",
                  message: `Failed to create missing user record: ${insertError.message}`,
                  metadata: {
                    ip,
                    userId: data.user.id,
                    authRestaurantId,
                    errorCode: insertError.code,
                  },
                });
              }
            } else {
              await logEvent({
                level: "INFO",
                endpoint: "/api/v1/auth/login",
                message:
                  "Successfully created missing user record from auth metadata",
                metadata: { ip, userId: data.user.id, authRestaurantId },
              });

              userRecord = {
                restaurant_id: authRestaurantId,
                two_factor_enabled: false,
                role: authRole,
              };
              restaurantId = authRestaurantId;
            }
          } catch (createError) {
            await logEvent({
              level: "ERROR",
              endpoint: "/api/v1/auth/login",
              message: `Exception creating missing user record: ${createError instanceof Error ? createError.message : String(createError)}`,
              metadata: { ip, userId: data.user.id, authRestaurantId },
            });
          }
        }

        // If we still don't have a user record, return error
        if (!userRecord) {
          await logEvent({
            level: "ERROR",
            endpoint: "/api/v1/auth/login",
            message:
              "No user record found and unable to create from auth metadata",
              metadata: {
                ip,
                userId: data.user.id,
                hasAuthMetadata: !!authRestaurantId,
              },
            });
          return new Response(
            "User record not found. Please contact support or re-register your account.",
            { status: 404 },
          );
        }
      }
    } else {
      if (userRecords.length > 1) {
        await logEvent({
          level: "WARN",
          endpoint: "/api/v1/auth/login",
          message: `Multiple user records found (${userRecords.length} records) - using first record`,
          metadata: {
            ip,
            userId: data.user.id,
            recordCount: userRecords.length,
          },
        });
      }

      // Use the first record (or only record if there's just one)
      userRecord = userRecords[0];
      restaurantId = userRecord?.restaurant_id;
    }

    if (!restaurantId) {
      await logEvent({
        level: "ERROR",
        endpoint: "/api/v1/auth/login",
        message: "No restaurant_id found in user record",
        metadata: { ip, userId: data.user.id },
      });
      return new Response(
        "Failed to retrieve user information: No restaurant_id",
        { status: 500 },
      );
    }

    // 2. Get the restaurant's subdomain and approval status
    const { data: restaurant, error: restError } = await supabaseAdmin
      .from("restaurants")
      .select(
        "subdomain, default_language, is_verified, is_active, suspended_at",
      )
      .eq("id", restaurantId)
      .single();

    if (restError || !restaurant?.subdomain) {
      await logEvent({
        level: "ERROR",
        endpoint: "/api/v1/auth/login",
        message: `Failed to retrieve restaurant data: ${restError?.message || "No subdomain found"}`,
        metadata: { ip, userId: data.user.id },
      });
      return new Response(
        "Failed to retrieve restaurant information: No subdomain",
        { status: 500 },
      );
    }

    const restaurantSubdomain = restaurant.subdomain;
    // Each person keeps the language they signed in with. The restaurant's
    // default only applies when the request does not say.
    const language = pageLocale(req) ?? (restaurant.default_language || "en");

    if (!data.session?.access_token || !data.session?.refresh_token) {
      return new Response("Authentication failed: No session data", {
        status: 401,
      });
    }

    const isDevelopment = process.env.NEXT_PRIVATE_DEVELOPMENT === "true";
    const productionUrl =
      process.env.NEXT_PUBLIC_PRODUCTION_URL || "coorder.ai";
    const { data: orgLink } = await supabaseAdmin
      .from("organization_restaurants")
      .select("owner_organizations(public_subdomain, approval_status)")
      .eq("restaurant_id", restaurantId)
      .maybeSingle();

    const ownerOrganization = Array.isArray(orgLink?.owner_organizations)
      ? orgLink.owner_organizations[0]
      : orgLink?.owner_organizations;
    const appSubdomain =
      ownerOrganization?.public_subdomain || restaurantSubdomain;

    // Check approval/suspension status before allowing access to the dashboard.
    const isSuspended = restaurant.suspended_at != null;
    const isPendingApproval = !restaurant.is_verified || !restaurant.is_active;

    if (isSuspended || isPendingApproval) {
      const reason = approvalReason({
        suspended_at: restaurant.suspended_at,
        approval_status: ownerOrganization?.approval_status,
      });
      const rootOrigin = isDevelopment
        ? "http://localhost:3000"
        : `https://${productionUrl}`;
      const pendingRedirectUrl = `${rootOrigin}/${language}/pending-approval?reason=${reason}`;

      await logEvent({
        level: "WARN",
        endpoint: "/api/v1/auth/login",
        message: `Login blocked for restaurant ${restaurantId}: ${reason}`,
        metadata: { ip, userId: data.user.id, restaurantId },
      });

      return NextResponse.json(
        {
          message: "Your restaurant account is not yet approved.",
          redirectUrl: pendingRedirectUrl,
        },
        { status: 403 },
      );
    }

    const rootDashboardAccess = await getRootDashboardAccess(data.user.id);

    const redirectUrl = rootDashboardAccess
      ? buildRootControlUrl(
          language,
          rootDashboardAccess.public_subdomain,
          rootDashboardAccess.onboarding_completed_at,
        )
      : buildBranchDashboardUrl(appSubdomain, language);

    if (userRecord.two_factor_enabled) {
      const pendingToken = await createPendingTwoFactorSessionToken({
        userId: data.user.id,
        restaurantId,
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        redirectUrl,
      });
      const twoFactorUrl = `/${language}/two-factor`;
      const response = NextResponse.json({
        message: "Two-factor authentication required",
        twoFactorRequired: true,
        redirectUrl: twoFactorUrl,
      });
      setPendingTwoFactorSessionCookie(response, pendingToken);
      return response;
    }

    const sessionError = await persistSupabaseSession({
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
    });

    if (sessionError) {
      await logEvent({
        level: "ERROR",
        endpoint: "/api/v1/auth/login",
        message: `Failed to persist user session: ${sessionError}`,
        metadata: { ip, userId: data.user.id },
      });
      return new Response("Failed to establish session", { status: 500 });
    }

    const response = NextResponse.json({
      message: "Login successful",
      subdomain: restaurantSubdomain,
      redirectUrl: redirectUrl,
    });
    return response;
  } catch (error: unknown) {
    let message = "An unknown error occurred";
    let stack;

    if (error instanceof Error) {
      message = error.message;
      stack = error.stack;
    }

    await logEvent({
      level: "ERROR",
      endpoint: "/api/v1/login",
      message: message,
      metadata: { ip, stack: stack },
    });
    return new Response("Internal Server Error", { status: 500 });
  }
}
