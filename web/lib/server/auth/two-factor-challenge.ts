import "server-only";

import { jwtDecrypt, EncryptJWT } from "jose";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

const PENDING_TWO_FACTOR_COOKIE = "pending_2fa_session";
const PENDING_TWO_FACTOR_MAX_AGE_SECONDS = 5 * 60;

export interface PendingTwoFactorSession {
  userId: string;
  restaurantId: string | null;
  platformFactorId?: string;
  accessToken: string;
  refreshToken: string;
  redirectUrl: string;
}

function getJwtSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is required for two-factor login challenges");
  }
  return createHash("sha256").update("pending-2fa:").update(secret).digest();
}

function getSharedCookieDomain(): string | undefined {
  if (process.env.NEXT_PRIVATE_DEVELOPMENT === "true") return undefined;
  const host = process.env.NEXT_PUBLIC_PRODUCTION_URL;
  return host ? `.${host}` : undefined;
}

export async function createPendingTwoFactorSessionToken(
  session: PendingTwoFactorSession,
): Promise<string> {
  return new EncryptJWT({
    platformFactorId: session.platformFactorId,
    type: "pending_2fa_session",
    userId: session.userId,
    restaurantId: session.restaurantId,
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    redirectUrl: session.redirectUrl,
  })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(`${PENDING_TWO_FACTOR_MAX_AGE_SECONDS}s`)
    .encrypt(getJwtSecretKey());
}

export function setPendingTwoFactorSessionCookie(
  response: NextResponse,
  token: string,
): void {
  response.cookies.set(PENDING_TWO_FACTOR_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NEXT_PRIVATE_DEVELOPMENT !== "true",
    sameSite: "lax",
    path: "/",
    maxAge: PENDING_TWO_FACTOR_MAX_AGE_SECONDS,
    ...(getSharedCookieDomain() ? { domain: getSharedCookieDomain() } : {}),
  });
}

export function clearPendingTwoFactorSessionCookie(
  response: NextResponse,
): void {
  response.cookies.set(PENDING_TWO_FACTOR_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NEXT_PRIVATE_DEVELOPMENT !== "true",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    ...(getSharedCookieDomain() ? { domain: getSharedCookieDomain() } : {}),
  });
}

export async function readPendingTwoFactorSession(): Promise<PendingTwoFactorSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PENDING_TWO_FACTOR_COOKIE)?.value;
  if (!token) return null;

  const { payload } = await jwtDecrypt(token, getJwtSecretKey(), {
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
  });
  const platformFactorId = typeof payload.platformFactorId === "string" ? payload.platformFactorId : undefined;
  if (payload.type !== "pending_2fa_session") return null;

  const userId = typeof payload.userId === "string" ? payload.userId : null;
  const restaurantId =
    typeof payload.restaurantId === "string" ? payload.restaurantId : null;
  const accessToken =
    typeof payload.accessToken === "string" ? payload.accessToken : null;
  const refreshToken =
    typeof payload.refreshToken === "string" ? payload.refreshToken : null;
  const redirectUrl =
    typeof payload.redirectUrl === "string" ? payload.redirectUrl : null;

  if (!userId || (!restaurantId && !platformFactorId) || !accessToken || !refreshToken || !redirectUrl) {
    return null;
  }

  return {
    userId,
    platformFactorId,
    restaurantId,
    accessToken,
    refreshToken,
    redirectUrl,
  };
}
