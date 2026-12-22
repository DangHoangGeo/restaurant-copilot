import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffOrderAccess } from "@/lib/server/orders/staff-access";
import {
  LINE_SOURCES,
  LINE_TARGETS,
  moveOrderLines,
} from "@/lib/server/orders/line-status";

const NO_STORE = { "Cache-Control": "private, no-store" };
/** Larger than any real ticket; keeps one request bounded. */
const MAX_LINES_PER_MOVE = 100;

const moveSchema = z.object({
  branch_id: z.string().uuid(),
  to: z.enum(LINE_TARGETS),
  lines: z
    .array(z.object({ id: z.string().uuid(), from: z.enum(LINE_SOURCES) }))
    .min(1)
    .max(MAX_LINES_PER_MOVE),
});

const failure = (error: string, status: number) =>
  NextResponse.json({ success: false, error }, { status, headers: NO_STORE });

/**
 * PATCH /api/v1/owner/orders/queue/lines
 *
 * Moves the dishes of one staff action in a single request. `branch_id` only
 * states which branch the screen shows; writes always use the actor's active
 * branch. A dish that changed step meanwhile is skipped, never moved back.
 */
export async function PATCH(req: NextRequest): Promise<Response> {
  const access = await requireStaffOrderAccess(
    req,
    "order_items",
    "UPDATE",
    "orders-queue-lines",
  );
  if (access.denied === "unauthorized") return failure("unauthorized", 401);
  if (access.denied === "forbidden") return failure("forbidden", 403);
  if (access.denied) return access.denied;

  const parsed = moveSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return failure("invalid_request", 400);
  const { branch_id, to, lines } = parsed.data;
  if (branch_id !== access.actor.restaurantId)
    return failure("scope_changed", 409);

  try {
    const moved = await moveOrderLines(access.actor.restaurantId, to, lines);
    return NextResponse.json(
      { success: true, data: { moved } },
      { headers: NO_STORE },
    );
  } catch {
    console.error("Order line move failed", { code: "unavailable" });
    return failure("unavailable", 503);
  }
}
