import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffOrderAccess } from "@/lib/server/orders/staff-access";
import { LINE_SOURCES, LINE_TARGETS, moveOrderLines } from "@/lib/server/orders/line-status";

// `expected` is the step the screen showed. Web builds released before it
// omit it; they can still only move a dish forward.
const updateStatusSchema = z.object({
  status: z.enum(LINE_TARGETS),
  expected: z.enum(LINE_SOURCES).optional(),
});

const failure = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

/** Moves one dish. The queue screen uses `orders/queue/lines` instead. */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ itemId: string }> },
): Promise<Response> {
  const access = await requireStaffOrderAccess(req, "order_items", "UPDATE", "order-item-status");
  if (access.denied === "unauthorized") return failure("Unauthorized", 401);
  if (access.denied === "forbidden") return failure("Forbidden", 403);
  if (access.denied) return access.denied;

  const itemId = z.string().uuid().safeParse((await params).itemId);
  const parsed = updateStatusSchema.safeParse(await req.json().catch(() => null));
  if (!itemId.success || !parsed.success) return failure("Invalid status", 400);

  try {
    const moved = await moveOrderLines(access.actor.restaurantId, parsed.data.status, [
      { id: itemId.data, from: parsed.data.expected },
    ]);
    // Unknown, closed, in another branch or already moved: nothing was written.
    if (moved.length === 0) return failure("Order item changed", 409);
    return NextResponse.json({ success: true });
  } catch {
    console.error("Order item status update failed", { code: "unavailable" });
    return failure("Failed to update status", 503);
  }
}
