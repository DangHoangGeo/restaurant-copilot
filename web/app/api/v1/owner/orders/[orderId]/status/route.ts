import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { requireStaffOrderAccess } from "@/lib/server/orders/staff-access";

// `new` and `serving` follow from the dishes, so staff only end a ticket.
const updateOrderStatusSchema = z.object({ status: z.enum(["completed", "canceled"]) });

const failure = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

/** Ends one open ticket. A ticket another screen already ended is refused. */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> },
): Promise<Response> {
  const access = await requireStaffOrderAccess(req, "orders", "UPDATE", "order-status");
  if (access.denied === "unauthorized") return failure("Unauthorized", 401);
  if (access.denied === "forbidden") return failure("Forbidden", 403);
  if (access.denied) return access.denied;

  const orderId = z.string().uuid().safeParse((await params).orderId);
  const parsed = updateOrderStatusSchema.safeParse(await req.json().catch(() => null));
  if (!orderId.success || !parsed.success) return failure("Invalid status", 400);

  const { data, error } = await supabaseAdmin
    .from("orders")
    .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
    .eq("id", orderId.data)
    .eq("restaurant_id", access.actor.restaurantId)
    .in("status", ["new", "serving"])
    .select("id");

  if (error) {
    // CO412: a dish arrived after this total was calculated.
    if (error.code === "CO412") return failure("Order bill changed", 409);
    console.error("Order status update failed", { code: error.code });
    return failure("Failed to update order status", 503);
  }
  if (!data?.length) return failure("Order already closed", 409);
  return NextResponse.json({ success: true });
}
