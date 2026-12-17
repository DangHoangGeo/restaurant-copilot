import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const cookieName = "coorder_guest";
const lifetime = 12 * 60 * 60;

function proof(restaurantId: string, sessionId: string, expires: number) {
  const key = process.env.CUSTOMER_SESSION_CODE_SECRET || process.env.JWT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Guest signing key unavailable");
  return createHmac("sha256", key)
    .update(JSON.stringify(["guest-v1", restaurantId, sessionId, expires]))
    .digest("base64url");
}

// One current party per restaurant host. Joining a new table replaces the proof.
export function grantGuestAccess(response: NextResponse, restaurantId: string, sessionId: string) {
  const expires = Math.floor(Date.now() / 1000) + lifetime;
  response.cookies.set(cookieName, expires + "." + proof(restaurantId, sessionId, expires), {
    path: "/api/v1/customer", maxAge: lifetime, sameSite: "lax", httpOnly: true,
    secure: process.env.NEXT_PRIVATE_DEVELOPMENT !== "true",
  });
  return response;
}

export function requireGuestAccess(req: NextRequest, restaurantId: string, sessionId: string) {
  const value = req.cookies.get(cookieName)?.value ?? "";
  const match = /^(\d{10})\.([\w-]{43})$/.exec(value);
  if (match && Number(match[1]) > Date.now() / 1000 &&
      timingSafeEqual(Buffer.from(match[2]), Buffer.from(proof(restaurantId, sessionId, Number(match[1]))))) {
    return null;
  }
  return NextResponse.json({ success: false, error: "Join this table first" }, { status: 403 });
}
