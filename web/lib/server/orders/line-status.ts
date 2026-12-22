import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { QueueLineStatus } from "@/shared/types/order-queue";

/** Steps staff can move a dish to. Canceling is a separate decision. */
export const LINE_TARGETS = ["preparing", "ready", "served"] as const;
export type LineTarget = (typeof LINE_TARGETS)[number];
export const LINE_SOURCES = ["new", "preparing", "ready"] as const;
export type LineSource = (typeof LINE_SOURCES)[number];

const STEP: Record<Exclude<QueueLineStatus, "canceled">, number> = {
  new: 0,
  preparing: 1,
  ready: 2,
  served: 3,
};

/** The states a dish may leave to reach `to`: only earlier steps. */
export function sourcesFor(to: LineTarget): LineSource[] {
  return LINE_SOURCES.filter((from) => STEP[from] < STEP[to]);
}

export class LineStatusError extends Error {
  constructor(readonly code: "unavailable") {
    super(code);
  }
}

/**
 * Moves dishes forward on open tickets in one branch. Each write states the
 * step the screen was showing, so the database skips a dish another screen
 * already moved instead of pushing it back. Returns the IDs that moved.
 */
export async function moveOrderLines(
  restaurantId: string,
  to: LineTarget,
  lines: Array<{ id: string; from?: LineSource }>,
): Promise<string[]> {
  const allowed = sourcesFor(to);
  const { data: open, error: readError } = await supabaseAdmin
    .from("order_items")
    .select("id, orders!inner(status)")
    .eq("restaurant_id", restaurantId)
    .in(
      "id",
      lines.map((line) => line.id),
    )
    .in("orders.status", ["new", "serving"]);
  if (readError) throw new LineStatusError("unavailable");
  const openIds = new Set((open ?? []).map((row) => row.id as string));

  // Lines shown at the same step move in one statement.
  const groups = new Map<string, { ids: string[]; from: LineSource[] }>();
  for (const line of lines) {
    if (!openIds.has(line.id)) continue;
    const from = line.from
      ? allowed.filter((step) => step === line.from)
      : allowed;
    if (from.length === 0) continue;
    const key = from.join();
    const group = groups.get(key) ?? { ids: [], from };
    group.ids.push(line.id);
    groups.set(key, group);
  }

  const moved: string[] = [];
  for (const { ids, from } of groups.values()) {
    const { data, error } = await supabaseAdmin
      .from("order_items")
      .update({ status: to, updated_at: new Date().toISOString() })
      .eq("restaurant_id", restaurantId)
      .in("id", ids)
      .in("status", from)
      .select("id");
    if (error) throw new LineStatusError("unavailable");
    for (const row of data ?? []) moved.push(row.id as string);
  }
  return moved;
}
