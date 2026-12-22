import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  DEFAULT_RESTAURANT_TIMEZONE,
  getLocalDateRange,
  getLocalDateString,
  getLocalDayRange,
} from "@/lib/server/dashboard/dates";
import type {
  BranchOrderQueue,
  QueueLine,
  QueueLineStatus,
  QueueOrder,
  QueueOrderStatus,
  QueueStation,
} from "@/shared/types/order-queue";

/** Open tickets are never date-filtered, so bound the read and disclose truncation. */
export const OPEN_TICKET_LIMIT = 200;
export const CLOSED_TICKET_LIMIT = 100;
/** Matches the reporting window allowed by the orders read. */
export const SERVICE_DATE_LOOKBACK_DAYS = 92;

const OPEN_STATUSES: QueueOrderStatus[] = ["new", "serving"];
const CLOSED_STATUSES: QueueOrderStatus[] = ["completed", "canceled"];
const LINE_STATUSES = new Set<QueueLineStatus>(["new", "preparing", "ready", "served", "canceled"]);
const STATIONS = new Set<QueueStation>(["food", "drink", "other"]);

const ORDER_SELECT = `
  id, status, guest_count, total_amount, created_at, updated_at,
  tables ( id, name ),
  order_items (
    id, order_id, quantity, notes, status, price_at_order, topping_ids, created_at,
    menu_items ( id, code, name_en, name_ja, name_vi, prep_station, tags ),
    menu_item_sizes ( id, size_key, name_en, name_ja, name_vi )
  )
`;

interface LabelRow {
  name_en: string | null;
  name_ja: string | null;
  name_vi: string | null;
}
type One<T> = T | T[] | null;
interface LineRow {
  id: string;
  order_id: string;
  quantity: number;
  notes: string | null;
  status: string;
  price_at_order: number | string | null;
  topping_ids: string[] | null;
  created_at: string;
  menu_items: One<LabelRow & { id: string; code: string | null; prep_station: string | null; tags: string[] | null }>;
  menu_item_sizes: One<LabelRow & { id: string; size_key: string }>;
}
interface OrderRow {
  id: string;
  status: string;
  guest_count: number | null;
  total_amount: number | string | null;
  created_at: string;
  updated_at: string | null;
  tables: One<{ id: string; name: string }>;
  order_items: LineRow[] | null;
}
interface ToppingRow extends LabelRow {
  id: string;
}

export class BranchQueueError extends Error {
  constructor(readonly code: "invalid_date" | "not_found" | "unavailable") {
    super(code);
  }
}

const first = <T,>(value: One<T>): T | null => (Array.isArray(value) ? value[0] ?? null : value);
const label = (row: LabelRow) => ({
  name_en: row.name_en ?? "",
  name_ja: row.name_ja ?? row.name_en ?? "",
  name_vi: row.name_vi ?? row.name_en ?? "",
});
const money = (value: number | string | null) => {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
};
const byCreated = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) =>
  a.created_at === b.created_at ? a.id.localeCompare(b.id) : a.created_at.localeCompare(b.created_at);

/**
 * Accepts today or an earlier service date inside the lookback window.
 * Returns the validated date or throws `invalid_date`.
 */
export function resolveServiceDate(requested: string | null | undefined, today: string): string {
  if (!requested) return today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requested) || Number.isNaN(Date.parse(`${requested}T00:00:00Z`))) {
    throw new BranchQueueError("invalid_date");
  }
  const [earliest] = getLocalDateRange(today, SERVICE_DATE_LOOKBACK_DAYS + 1);
  if (requested > today || requested < earliest) throw new BranchQueueError("invalid_date");
  return requested;
}

function toLine(row: LineRow, toppings: Map<string, ToppingRow>): QueueLine {
  const item = first(row.menu_items);
  const size = first(row.menu_item_sizes);
  const station = item?.prep_station as QueueStation | null;
  return {
    id: row.id,
    order_id: row.order_id,
    quantity: row.quantity,
    notes: row.notes?.trim() ? row.notes : null,
    status: LINE_STATUSES.has(row.status as QueueLineStatus) ? (row.status as QueueLineStatus) : "new",
    price_at_order: money(row.price_at_order),
    created_at: row.created_at,
    menu_item: item
      ? {
          id: item.id,
          code: item.code,
          ...label(item),
          prep_station: station && STATIONS.has(station) ? station : null,
          tags: item.tags ?? [],
        }
      : null,
    size: size ? { id: size.id, size_key: size.size_key, ...label(size) } : null,
    toppings: (row.topping_ids ?? [])
      .map((id) => toppings.get(id))
      .filter((topping): topping is ToppingRow => Boolean(topping))
      .map((topping) => ({ id: topping.id, ...label(topping) })),
  };
}

function toOrder(row: OrderRow, toppings: Map<string, ToppingRow>): QueueOrder {
  const table = first(row.tables);
  return {
    id: row.id,
    status: row.status as QueueOrderStatus,
    guest_count: row.guest_count,
    total_amount: money(row.total_amount),
    created_at: row.created_at,
    updated_at: row.updated_at,
    table: table ? { id: table.id, name: table.name } : null,
    lines: (row.order_items ?? []).map((line) => toLine(line, toppings)).sort(byCreated),
  };
}

/**
 * Reads the queue for one branch. The caller must pass the branch resolved from
 * the authenticated actor, never a submitted ID.
 */
export async function getBranchOrderQueue(
  restaurantId: string,
  options: { serviceDate?: string | null; now?: Date } = {},
): Promise<BranchOrderQueue> {
  const now = options.now ?? new Date();
  const { data: branch, error: branchError } = await supabaseAdmin
    .from("restaurants")
    .select("id, name, timezone, currency")
    .eq("id", restaurantId)
    .maybeSingle();
  if (branchError) throw new BranchQueueError("unavailable");
  if (!branch) throw new BranchQueueError("not_found");

  const timezone = (branch.timezone as string | null) || DEFAULT_RESTAURANT_TIMEZONE;
  const today = getLocalDateString(timezone, now);
  const serviceDate = resolveServiceDate(options.serviceDate, today);
  const day = getLocalDayRange(serviceDate, timezone);

  const [openResult, closedResult] = await Promise.all([
    supabaseAdmin
      .from("orders")
      .select(ORDER_SELECT)
      .eq("restaurant_id", restaurantId)
      .in("status", OPEN_STATUSES)
      .order("created_at", { ascending: true })
      .limit(OPEN_TICKET_LIMIT + 1),
    supabaseAdmin
      .from("orders")
      .select(ORDER_SELECT)
      .eq("restaurant_id", restaurantId)
      .in("status", CLOSED_STATUSES)
      .gte("created_at", day.start)
      .lte("created_at", day.end)
      .order("created_at", { ascending: false })
      .limit(CLOSED_TICKET_LIMIT + 1),
  ]);
  if (openResult.error || closedResult.error) throw new BranchQueueError("unavailable");

  const openRows = (openResult.data ?? []) as unknown as OrderRow[];
  const closedRows = (closedResult.data ?? []) as unknown as OrderRow[];
  const shownOpen = openRows.slice(0, OPEN_TICKET_LIMIT);
  const shownClosed = closedRows.slice(0, CLOSED_TICKET_LIMIT);

  const toppingIds = new Set<string>();
  for (const order of [...shownOpen, ...shownClosed]) {
    for (const line of order.order_items ?? []) line.topping_ids?.forEach((id) => toppingIds.add(id));
  }
  const toppings = new Map<string, ToppingRow>();
  if (toppingIds.size > 0) {
    const { data, error } = await supabaseAdmin
      .from("toppings")
      .select("id, name_en, name_ja, name_vi")
      .in("id", [...toppingIds])
      .eq("restaurant_id", restaurantId);
    // A missing modifier name would change what the kitchen cooks: fail the read.
    if (error) throw new BranchQueueError("unavailable");
    for (const topping of (data ?? []) as ToppingRow[]) toppings.set(topping.id, topping);
  }

  return {
    branch: {
      id: branch.id as string,
      name: branch.name as string,
      timezone,
      currency: (branch.currency as string | null) || "JPY",
    },
    service_date: serviceDate,
    today,
    as_of: now.toISOString(),
    open: shownOpen.map((row) => toOrder(row, toppings)),
    closed: shownClosed.map((row) => toOrder(row, toppings)),
    truncated: {
      open: openRows.length > OPEN_TICKET_LIMIT,
      closed: closedRows.length > CLOSED_TICKET_LIMIT,
    },
  };
}
