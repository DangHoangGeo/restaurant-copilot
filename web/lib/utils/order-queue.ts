import type {
  BranchOrderQueue,
  QueueLabel,
  QueueLine,
  QueueLineStatus,
  QueueOrder,
  QueueStation,
} from "@/shared/types/order-queue";

export type StationFilter = "all" | QueueStation;
export type QueueView = "open" | "closed";
export type QueueLayout = "tickets" | "lines";
export type ActionableStatus = "new" | "preparing" | "ready";

const STAGE: Record<QueueLineStatus, number> = { new: 0, preparing: 1, ready: 2, served: 3, canceled: 9 };
const NEXT: Record<ActionableStatus, QueueLineStatus> = { new: "preparing", preparing: "ready", ready: "served" };

/** Kitchen destination for a line: the menu's prep station, else a drink tag, else food. */
export function lineStation(line: QueueLine): QueueStation {
  const station = line.menu_item?.prep_station;
  if (station) return station;
  return (line.menu_item?.tags ?? []).some((tag) => tag.toLowerCase() === "drink") ? "drink" : "food";
}

export function nextLineStatus(status: QueueLineStatus): QueueLineStatus | null {
  return status in NEXT ? NEXT[status as ActionableStatus] : null;
}

/** True when `actual` is the target or a later kitchen state (a colleague moved it further). */
export function reachedStatus(actual: QueueLineStatus, target: QueueLineStatus): boolean {
  if (actual === "canceled" || target === "canceled") return actual === target;
  return STAGE[actual] >= STAGE[target];
}

export function localized(labelValue: QueueLabel | null | undefined, locale: string): string {
  if (!labelValue) return "";
  const key = `name_${locale}` as keyof QueueLabel;
  return labelValue[key] || labelValue.name_en || labelValue.name_ja || labelValue.name_vi;
}

export const lineAmount = (line: QueueLine) => line.price_at_order * line.quantity;

export function formatMoney(amount: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
  } catch {
    return `${amount.toLocaleString(locale)} ${currency}`;
  }
}

export function orderAmount(order: QueueOrder): number {
  if (order.lines.length === 0) return order.total_amount;
  return order.lines.filter((line) => line.status !== "canceled").reduce((sum, line) => sum + lineAmount(line), 0);
}

export interface StageCounts {
  new: number;
  preparing: number;
  ready: number;
  served: number;
  canceled: number;
}

export function stageCounts(lines: QueueLine[]): StageCounts {
  const counts: StageCounts = { new: 0, preparing: 0, ready: 0, served: 0, canceled: 0 };
  for (const line of lines) counts[line.status] += line.quantity;
  return counts;
}

export function visibleLines(order: QueueOrder, station: StationFilter): QueueLine[] {
  return station === "all" ? order.lines : order.lines.filter((line) => lineStation(line) === station);
}

/**
 * The earliest kitchen stage that still has work on this ticket, for one
 * group action covering every line at that stage.
 */
export function ticketNextStep(lines: QueueLine[]): { from: ActionableStatus; to: QueueLineStatus; lines: QueueLine[] } | null {
  for (const from of ["new", "preparing", "ready"] as ActionableStatus[]) {
    const matching = lines.filter((line) => line.status === from);
    if (matching.length > 0) return { from, to: NEXT[from], lines: matching };
  }
  return null;
}

export function matchesSearch(order: QueueOrder, term: string): boolean {
  const needle = term.trim().toLowerCase();
  if (!needle) return true;
  return (order.table?.name.toLowerCase().includes(needle) ?? false) || order.id.slice(-6).toLowerCase().includes(needle);
}

export interface QueueFilters {
  view: QueueView;
  station: StationFilter;
  search: string;
}

export function filterTickets(queue: BranchOrderQueue, filters: QueueFilters): QueueOrder[] {
  const source = filters.view === "open" ? queue.open : queue.closed;
  return source.filter((order) => {
    if (!matchesSearch(order, filters.search)) return false;
    if (filters.station === "all") return true;
    return visibleLines(order, filters.station).length > 0;
  });
}

export function activeFilterCount(filters: QueueFilters, serviceDate: string, today: string): number {
  return (
    (filters.station !== "all" ? 1 : 0) +
    (filters.search.trim() ? 1 : 0) +
    (filters.view !== "open" ? 1 : 0) +
    (filters.view === "closed" && serviceDate !== today ? 1 : 0)
  );
}

/** Open lines ordered oldest first for the line layout. */
export function openLines(orders: QueueOrder[], station: StationFilter) {
  return orders
    .flatMap((order) => visibleLines(order, station).map((line) => ({ line, order })))
    .filter(({ line }) => line.status !== "served")
    .sort((a, b) => a.line.created_at.localeCompare(b.line.created_at) || a.line.id.localeCompare(b.line.id));
}

export interface QueueEvent {
  kind: "line_canceled" | "ticket_closed";
  key: string;
  table: string | null;
  label: string;
  status?: string;
}

export interface QueueDiff {
  added: string[];
  events: QueueEvent[];
}

/**
 * Compares two successful reads of the same branch. Lines missing from the
 * previous read are new; lines that turned canceled and tickets that left the
 * open list are reported so a missed update is never silent.
 */
export function diffQueues(previous: BranchOrderQueue, next: BranchOrderQueue, locale: string): QueueDiff {
  const before = new Map<string, QueueLine>();
  for (const order of [...previous.open, ...previous.closed]) for (const line of order.lines) before.set(line.id, line);
  const nextOpenIds = new Set(next.open.map((order) => order.id));
  const nextClosed = new Map(next.closed.map((order) => [order.id, order]));

  const added: string[] = [];
  const events: QueueEvent[] = [];
  for (const order of [...next.open, ...next.closed]) {
    for (const line of order.lines) {
      const earlier = before.get(line.id);
      if (!earlier && order.status !== "completed" && order.status !== "canceled") added.push(line.id);
      if (line.status === "canceled" && earlier && earlier.status !== "canceled") {
        events.push({
          kind: "line_canceled",
          key: `cancel:${line.id}`,
          table: order.table?.name ?? null,
          label: `${line.quantity} × ${localized(line.menu_item, locale)}`,
        });
      }
    }
  }
  for (const order of previous.open) {
    if (nextOpenIds.has(order.id)) continue;
    events.push({
      kind: "ticket_closed",
      key: `close:${order.id}`,
      table: order.table?.name ?? null,
      label: order.id.slice(-6),
      status: nextClosed.get(order.id)?.status,
    });
  }
  return { added, events };
}

export interface GroupOutcome {
  confirmed: QueueLine[];
  remaining: QueueLine[];
}

/** Classifies requested lines by the authoritative read, never by write responses. */
export function groupOutcome(queue: BranchOrderQueue, requested: Map<string, QueueLineStatus>): GroupOutcome {
  const current = new Map<string, QueueLine>();
  for (const order of [...queue.open, ...queue.closed]) for (const line of order.lines) current.set(line.id, line);
  const confirmed: QueueLine[] = [];
  const remaining: QueueLine[] = [];
  for (const [id, target] of requested) {
    const line = current.get(id);
    if (!line) continue;
    (reachedStatus(line.status, target) ? confirmed : remaining).push(line);
  }
  return { confirmed, remaining };
}

/**
 * Lines that still have the state they were shown with. The item-status
 * writer takes no expected state, so a screen writes only these: a line another
 * screen moved meanwhile is never pushed back to an earlier step.
 */
export function unchangedLines(queue: BranchOrderQueue, shown: QueueLine[]): QueueLine[] {
  const current = new Map<string, QueueLine>();
  for (const order of queue.open) for (const line of order.lines) current.set(line.id, line);
  return shown.filter((line) => current.get(line.id)?.status === line.status);
}

export function minutesSince(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
}
