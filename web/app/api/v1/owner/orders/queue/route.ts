import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/server/getUserFromRequest";
import { checkAuthorization } from "@/lib/server/rolePermissions";
import { protectEndpoint, RATE_LIMIT_CONFIGS } from "@/lib/server/rateLimit";
import { BranchQueueError, getBranchOrderQueue } from "@/lib/server/orders/branch-queue";
import type { BranchOrderQueueError } from "@/shared/types/order-queue";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function failure(error: BranchOrderQueueError, status: number, extra?: Record<string, string>) {
  return NextResponse.json({ success: false, error, ...extra }, { status, headers: NO_STORE });
}

/**
 * GET /api/v1/owner/orders/queue?branchId=<expected>&date=<YYYY-MM-DD>
 *
 * Reads the active branch resolved for the signed-in actor. `branchId` only
 * states which branch the screen is showing: a different active branch returns
 * 409 so a stale tab never shows one branch's queue under another's name.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const limited = await protectEndpoint(req, RATE_LIMIT_CONFIGS.QUERY, "orders-queue");
  if (limited) return limited;

  const user = await getUserFromRequest();
  if (!user?.restaurantId) return failure("unauthorized", 401);
  if (checkAuthorization(user, "orders", "SELECT")) return failure("forbidden", 403);

  const params = req.nextUrl.searchParams;
  const expected = params.get("branchId");
  if (expected && expected !== user.restaurantId) {
    return failure("scope_changed", 409);
  }

  try {
    const queue = await getBranchOrderQueue(user.restaurantId, { serviceDate: params.get("date") });
    return NextResponse.json({ success: true, data: queue }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof BranchQueueError && error.code === "invalid_date") {
      return failure("invalid_date", 400);
    }
    if (error instanceof BranchQueueError && error.code === "not_found") {
      return failure("forbidden", 403);
    }
    console.error("Order queue read failed", {
      code: error instanceof BranchQueueError ? error.code : "unexpected",
    });
    return failure("unavailable", 503);
  }
}
