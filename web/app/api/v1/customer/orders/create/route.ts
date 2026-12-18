import { requireGuestAccess } from "@/lib/server/guest-access";
import { NextRequest, NextResponse } from "next/server";
import { diagnosticMetadata } from "@/lib/log-context";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { logger, startPerformanceTimer, endPerformanceTimer } from "@/lib/logger";
import {
  appendItemsToCustomerSession,
  getCustomerSessionOrder,
  isCustomerSessionActiveStatus,
} from "@/lib/server/customer-session";
import { dispatchBackgroundJob } from "@/lib/server/jobs";
import {
  protectEndpoint,
  rateLimitByKey,
  RATE_LIMIT_CONFIGS,
} from "@/lib/server/rateLimit";

const orderSchema = z.object({
  restaurantId: z.string().uuid(),
  sessionId: z.string().uuid(),
  items: z.array(
    z.object({
      menuItemId: z.string().uuid(),
      quantity: z.number().int().min(1),
      notes: z.string().optional(),
      menu_item_size_id: z.string().uuid().optional(),
      topping_ids: z.array(z.string().uuid()).optional(),
    }),
  ),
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

// Provider messages, hints and nested causes may contain guest input.
function failureContext(requestId: string, error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  return diagnosticMetadata({ requestId, code });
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
    const body = await req.json();
    const parse = orderSchema.safeParse(body);
    if (!parse.success) {
      await logger.error('orders-create-api', 'Order validation failed', {
        requestId,
        issueCount: parse.error.issues.length,
      });
      return NextResponse.json({ success: false, errors: parse.error.errors }, { status: 400 });
    }

    const { sessionId, items, restaurantId } = parse.data;
    const denied = requireGuestAccess(req, restaurantId, sessionId);
    if (denied) return denied;
    // After the guest proof, so another party cannot spend this budget.
    const partyLimited = await rateLimitByKey(
      `${restaurantId}:${sessionId}`,
      RATE_LIMIT_CONFIGS.GUEST_PARTY,
      "customer-orders-create-session",
    );
    if (partyLimited) return partyLimited;
    const orderRow = await getCustomerSessionOrder({ sessionId, restaurantId });
    if (!orderRow || !isCustomerSessionActiveStatus(orderRow.status)) {
      return NextResponse.json({ success: false, error: "Invalid or expired session" }, { status: 400 });
    }

    let updatedOrder: Awaited<ReturnType<typeof appendItemsToCustomerSession>>;
    try {
      updatedOrder = await appendItemsToCustomerSession({
        restaurantId,
        sessionId,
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
      throw appendError;
    }

    try {
      await Promise.all([
        dispatchBackgroundJob("receipt.confirmation", {
          jobId: `${requestId}-receipt`,
          restaurantId,
          orderId: updatedOrder.order_id,
          metadata: { sessionId },
        }),
        dispatchBackgroundJob("analytics.snapshot_rebuild", {
          jobId: `${requestId}-analytics`,
          restaurantId,
          orderId: updatedOrder.order_id,
        }),
      ]);
    } catch (jobError) {
      await logger.warn("orders-create-api", "Order side-effect dispatch failed", {
        ...failureContext(requestId, jobError),
        orderId: updatedOrder.order_id,
        restaurantId,
      }, restaurantId);
    }

    await endPerformanceTimer(requestId, 'orders-create-api', restaurantId);
    return NextResponse.json({
      success: true,
      orderId: updatedOrder.order_id,
      totalAmount: updatedOrder.total_amount,
    });
  } catch (error) {
    await logger.error('orders-create-api', 'Unexpected order creation failure', failureContext(requestId, error));
    return NextResponse.json({ success: false, error: "Failed to save order items" }, { status: 500 });
  }
}
