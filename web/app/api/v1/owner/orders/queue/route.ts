import { NextRequest, NextResponse } from "next/server";
import { requireStaffOrderAccess } from "@/lib/server/orders/staff-access";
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
export async function GET(req: NextRequest): Promise<Response> {
  const access = await requireStaffOrderAccess(req, "orders", "SELECT", "orders-queue");
  if (access.denied === "unauthorized") return failure("unauthorized", 401);
  if (access.denied === "forbidden") return failure("forbidden", 403);
  if (access.denied) return access.denied;
  const user = access.actor;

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
