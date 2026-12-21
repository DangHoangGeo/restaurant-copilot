/**
 * Branch order queue (UX3). One authorized branch's open tickets plus the
 * tickets closed on its current service day, as one reconciled read.
 */

export type QueueOrderStatus = "new" | "serving" | "completed" | "canceled";
export type QueueLineStatus = "new" | "preparing" | "ready" | "served" | "canceled";
export type QueueStation = "food" | "drink" | "other";

export interface QueueLabel {
  name_en: string;
  name_ja: string;
  name_vi: string;
}

export interface QueueLine {
  id: string;
  order_id: string;
  quantity: number;
  notes: string | null;
  status: QueueLineStatus;
  /** Unit price at acceptance. Size and toppings are already included. */
  price_at_order: number;
  created_at: string;
  menu_item: (QueueLabel & {
    id: string;
    code: string | null;
    prep_station: QueueStation | null;
    tags: string[];
  }) | null;
  size: (QueueLabel & { id: string; size_key: string }) | null;
  toppings: Array<QueueLabel & { id: string }>;
}

export interface QueueOrder {
  id: string;
  status: QueueOrderStatus;
  guest_count: number | null;
  total_amount: number;
  created_at: string;
  updated_at: string | null;
  table: { id: string; name: string } | null;
  lines: QueueLine[];
}

export interface BranchOrderQueue {
  branch: { id: string; name: string; timezone: string; currency: string };
  /** YYYY-MM-DD service date in the branch timezone used for closed tickets. */
  service_date: string;
  today: string;
  /** Server time of this successful read. */
  as_of: string;
  /** Every open ticket in the branch, oldest first, whatever day it opened. */
  open: QueueOrder[];
  /** Tickets created on the service date that are completed or canceled, newest first. */
  closed: QueueOrder[];
  truncated: { open: boolean; closed: boolean };
}

export type BranchOrderQueueError =
  | "unauthorized"
  | "forbidden"
  | "invalid_date"
  | "scope_changed"
  | "unavailable";
