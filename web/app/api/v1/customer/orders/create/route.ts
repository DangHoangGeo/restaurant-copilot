import { requireGuestAccess } from "@/lib/server/guest-access";
import { NextRequest, NextResponse } from "next/server";
import { diagnosticMetadata } from "@/lib/log-context";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { logger, startPerformanceTimer, endPerformanceTimer } from "@/lib/logger";
import { submitCustomerOrderRound } from "@/lib/server/customer-session";
import { dispatchBackgroundJob } from "@/lib/server/jobs";
import {
  protectEndpoint,
  rateLimitByKey,
  RATE_LIMIT_CONFIGS,
} from "@/lib/server/rateLimit";

const orderSchema = z.object({
  restaurantId: z.string().uuid(),
  sessionId: z.string().uuid(),
  // One ID per deliberate send, reused for every retry of that send. Builds
  // released before B5 omit it; each of their requests is a new send.
  submissionId: z.string().uuid().optional(),
  // Well above what the menu screen allows; they only bound a hostile body.
  items: z.array(
    z.object({
      menuItemId: z.string().uuid(),
      quantity: z.number().int().min(1).max(999),
      notes: z.string().max(500).optional(),
      menu_item_size_id: z.string().uuid().optional(),
      topping_ids: z.array(z.string().uuid()).max(50).optional(),
    }),
  ).min(1).max(100),
});

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The ordering function reports dishes that cannot be ordered right now as
// SQLSTATE CO409 with their IDs in DETAIL. Nothing was written.
function unavailableDishIds(error: unknown): string[] | null {
  if (!error || typeof error !== "object" || !("code" in error) || error.code !== "CO409") {
    return null;
  }
  const details = "details" in error && typeof error.details === "string" ? error.details : "";
  try {
    const parsed: unknown = JSON.parse(details);
    if (Array.isArray(parsed)) {
      return parsed.filter((id): id is string => typeof id === "string" && UUID_PATTERN.test(id));
    }
  } catch {
    // Fall through: the send failed without a usable list.
  }
  return [];
}

function databaseCode(error: unknown): string | null {
  return error && typeof error === "object" && "code" in error && typeof error.code === "string"
    ? error.code
    : null;
}

// Provider messages, hints and nested causes may contain guest input.
function failureContext(requestId: string, error: unknown) {
  return diagnosticMetadata({ requestId, code: databaseCode(error) });
}

export async function POST(req: NextRequest) {
  const requestId = randomUUID();
  startPerformanceTimer(requestId);
  
  const protectionError = await protectEndpoint(
    req,
    RATE_LIMIT_CONFIGS.GUEST_ADDRESS,
    "customer-orders-create",
    requestId,
  );
  if (protectionError) {
    return protectionError;
  }

  try {
    // An unreadable body (for example a phone that dropped mid-send) reached
    // nothing; the guest's retry carries the same submission ID.
    const body: unknown = await req.json().catch(() => undefined);
    if (body === undefined) {
      return NextResponse.json({ success: false, error: "Unreadable request" }, { status: 400 });
    }
    const parse = orderSchema.safeParse(body);
    if (!parse.success) {
      await logger.error('orders-create-api', 'Order validation failed', {
        requestId,
        issueCount: parse.error.issues.length,
      });
      return NextResponse.json({ success: false, errors: parse.error.errors }, { status: 400 });
    }

    const { sessionId, items, restaurantId } = parse.data;
    const source = parse.data.submissionId ? "guest" : "guest_legacy";
    const submissionId = parse.data.submissionId ?? randomUUID();
    const denied = requireGuestAccess(req, restaurantId, sessionId);
    if (denied) return denied;
    // After the guest proof, so another party cannot spend this budget.
    const partyLimited = await rateLimitByKey(
      `${restaurantId}:${sessionId}`,
      RATE_LIMIT_CONFIGS.GUEST_PARTY,
      "customer-orders-create-session",
    );
    if (partyLimited) return partyLimited;
    if (source === "guest_legacy") {
      await logger.warn("orders-create-api", "Guest send without a submission ID", {
        requestId,
        restaurantId,
      }, restaurantId);
    }

    // The database decides whether the seating is still open, so a retry of
    // a send recorded before the bill closed still gets its true result.
    let updatedOrder: Awaited<ReturnType<typeof submitCustomerOrderRound>>;
    try {
      updatedOrder = await submitCustomerOrderRound({
        restaurantId,
        sessionId,
        submissionId,
        source,
        items: items.map((item) => ({
          menu_item_id: item.menuItemId,
          quantity: item.quantity,
          notes: item.notes ?? null,
          menu_item_size_id: item.menu_item_size_id ?? null,
          topping_ids: item.topping_ids ?? [],
        })),
      });
    } catch (appendError) {
      const unavailableItemIds = unavailableDishIds(appendError);
      if (unavailableItemIds) {
        await logger.warn("orders-create-api", "Order refused: dishes unavailable", {
          requestId,
          restaurantId,
          unavailableCount: unavailableItemIds.length,
        }, restaurantId);
        return NextResponse.json({
          success: false,
          code: "ITEMS_UNAVAILABLE",
          error: "Some dishes can no longer be ordered",
          unavailableItemIds,
        }, { status: 409 });
      }
      switch (databaseCode(appendError)) {
        case "CO404":
          return NextResponse.json({ success: false, error: "Invalid or expired session" }, { status: 400 });
        case "CO410":
          return NextResponse.json({
            success: false,
            code: "SESSION_CLOSED",
            error: "This table's order is closed",
          }, { status: 409 });
        case "CO422":
          await logger.warn("orders-create-api", "Send refused: submission reused with other contents", {
            requestId,
            restaurantId,
          }, restaurantId);
          return NextResponse.json({
            success: false,
            code: "SUBMISSION_CHANGED",
            error: "This send was already received with different contents",
          }, { status: 409 });
      }
      throw appendError;
    }

    // Both jobs are safe to repeat. A retry dispatches them again under the
    // same IDs, which also covers a first attempt whose dispatch failed.
    try {
      await Promise.all([
        dispatchBackgroundJob("receipt.confirmation", {
          jobId: `${submissionId}-receipt`,
          restaurantId,
          orderId: updatedOrder.order_id,
          metadata: { sessionId },
        }),
        dispatchBackgroundJob("analytics.snapshot_rebuild", {
          jobId: `${submissionId}-analytics`,
          restaurantId,
          orderId: updatedOrder.order_id,
        }),
      ]);
    } catch (jobError) {
      await logger.warn("orders-create-api", "Order side-effect dispatch failed", {
        ...failureContext(requestId, jobError),
        orderId: updatedOrder.order_id,
        submissionId,
        restaurantId,
      }, restaurantId);
    }

    await endPerformanceTimer(requestId, 'orders-create-api', restaurantId);
    return NextResponse.json({
      success: true,
      orderId: updatedOrder.order_id,
      totalAmount: updatedOrder.total_amount,
      submissionId: updatedOrder.submission_id,
      replayed: updatedOrder.replayed,
    });
  } catch (error) {
    await logger.error('orders-create-api', 'Unexpected order creation failure', failureContext(requestId, error));
    return NextResponse.json({ success: false, error: "Failed to save order items" }, { status: 500 });
  }
}
