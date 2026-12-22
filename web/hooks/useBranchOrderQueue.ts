"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSupabaseRealtime } from "@/hooks/useSupabaseRealtime";
import type { BranchOrderQueue, BranchOrderQueueError } from "@/shared/types/order-queue";
import { diffQueues, type QueueEvent } from "@/lib/utils/order-queue";

/** Visible tabs reconcile on this cadence; realtime and focus only bring it forward. */
export const QUEUE_RECONCILE_MS = 30_000;
/** Two missed reconciliations mark the screen stale even without an error. */
export const QUEUE_STALE_MS = 75_000;
/** Changes arriving together share one read. */
export const QUEUE_NUDGE_MS = 400;
const MAX_EVENTS = 8;

export type QueueLoadState = "loading" | "ready" | "unavailable" | "scope_changed" | "denied";

export interface BranchOrderQueueState {
  queue: BranchOrderQueue | null;
  state: QueueLoadState;
  /** Client clock when the last successful read arrived. */
  receivedAt: number | null;
  /** Client clock of the last failed read after the last success, if any. */
  failedAt: number | null;
  reconciling: boolean;
  /** Line IDs that appeared since the user last cleared the marks. */
  unseen: Set<string>;
  events: QueueEvent[];
  /** Name of the branch shown before the server reported a different active branch. */
  switchedFrom: string | null;
}

const initial = (): BranchOrderQueueState => ({
  queue: null,
  state: "loading",
  receivedAt: null,
  failedAt: null,
  reconciling: true,
  unseen: new Set(),
  events: [],
  switchedFrom: null,
});

export function queueEndpoint(branchId: string | null | undefined, serviceDate: string | null): string {
  const params = new URLSearchParams();
  if (branchId) params.set("branchId", branchId);
  if (serviceDate) params.set("date", serviceDate);
  const query = params.toString();
  return `/api/v1/owner/orders/queue${query ? `?${query}` : ""}`;
}

export function useBranchOrderQueue({
  branchId,
  serviceDate,
  locale,
}: {
  branchId?: string | null;
  serviceDate: string | null;
  locale: string;
}) {
  const endpoint = queueEndpoint(branchId, serviceDate);
  const [snapshot, setSnapshot] = useState<BranchOrderQueueState>(initial);
  const sequence = useRef(0);
  const inFlight = useRef<AbortController | null>(null);
  /** The newest read, so a superseded caller can wait for its answer instead. */
  const latest = useRef<Promise<BranchOrderQueue | null> | null>(null);
  const localeRef = useRef(locale);
  localeRef.current = locale;

  const read = useCallback(async (id: number, self: () => Promise<BranchOrderQueue | null> | null): Promise<BranchOrderQueue | null> => {
    const superseded = () => {
      const newer = latest.current;
      return newer && newer !== self() ? newer : null;
    };
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    try {
      const response = await fetch(endpoint, { credentials: "include", cache: "no-store", signal: controller.signal });
      const body = (await response.json().catch(() => null)) as
        | { success: true; data: BranchOrderQueue }
        | { success: false; error: BranchOrderQueueError }
        | null;
      if (id !== sequence.current) return superseded();
      if (!response.ok || !body?.success) {
        const code = body && !body.success ? body.error : "unavailable";
        setSnapshot((current) => ({
          ...current,
          reconciling: false,
          failedAt: Date.now(),
          state:
            code === "scope_changed"
              ? "scope_changed"
              : code === "forbidden" || code === "unauthorized"
                ? "denied"
                : current.queue
                  ? "ready"
                  : "unavailable",
          // A different active branch must not leave the old queue on screen.
          ...(code === "scope_changed" || code === "forbidden" || code === "unauthorized"
            ? { queue: null, unseen: new Set<string>(), events: [] }
            : {}),
        }));
        return null;
      }
      const next = body.data;
      setSnapshot((current) => {
        const previous = current.queue;
        const sameScope = previous?.branch.id === next.branch.id && previous.service_date === next.service_date;
        if (!previous || !sameScope) {
          return {
            ...initial(),
            queue: next,
            state: "ready",
            reconciling: false,
            receivedAt: Date.now(),
            switchedFrom: previous && previous.branch.id !== next.branch.id ? previous.branch.name : null,
          };
        }
        const diff = diffQueues(previous, next, localeRef.current);
        const unseen = new Set(current.unseen);
        diff.added.forEach((lineId) => unseen.add(lineId));
        const known = new Set(current.events.map((event) => event.key));
        const events = [...diff.events.filter((event) => !known.has(event.key)), ...current.events].slice(0, MAX_EVENTS);
        return {
          ...current,
          queue: next,
          state: "ready",
          reconciling: false,
          receivedAt: Date.now(),
          failedAt: null,
          unseen,
          events,
        };
      });
      return next;
    } catch {
      if (id !== sequence.current || controller.signal.aborted) return superseded();
      setSnapshot((current) => ({
        ...current,
        reconciling: false,
        failedAt: Date.now(),
        state: current.queue ? "ready" : "unavailable",
      }));
      return null;
    }
  }, [endpoint]);

  const reconcile = useCallback((): Promise<BranchOrderQueue | null> => {
    const id = ++sequence.current;
    setSnapshot((current) => (current.reconciling ? current : { ...current, reconciling: true }));
    let promise: Promise<BranchOrderQueue | null> | null = null;
    promise = read(id, () => promise);
    latest.current = promise;
    return promise;
  }, [read]);

  // New scope (branch or service date): drop the previous queue before reading.
  useEffect(() => {
    sequence.current += 1;
    inFlight.current?.abort();
    setSnapshot(initial());
    void reconcile();
    return () => {
      sequence.current += 1;
      inFlight.current?.abort();
    };
  }, [reconcile]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void reconcile();
    };
    const interval = window.setInterval(tick, QUEUE_RECONCILE_MS);
    const onOffline = () => setSnapshot((current) => ({ ...current, failedAt: Date.now() }));
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", tick);
    window.addEventListener("offline", onOffline);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("online", tick);
      window.removeEventListener("offline", onOffline);
    };
  }, [reconcile]);

  // Realtime only schedules a reconciliation for this branch; it never sets
  // freshness. One read follows the first change of a burst and waits for a
  // running read, so a steady rush can neither postpone nor abort it.
  const nudgeTimer = useRef<number | null>(null);
  const nudge = useCallback(() => {
    if (nudgeTimer.current !== null) return;
    const timer = window.setTimeout(async () => {
      await latest.current;
      if (nudgeTimer.current !== timer) return;
      nudgeTimer.current = null;
      void reconcile();
    }, QUEUE_NUDGE_MS);
    nudgeTimer.current = timer;
  }, [reconcile]);
  useEffect(() => () => {
    if (nudgeTimer.current !== null) window.clearTimeout(nudgeTimer.current);
    nudgeTimer.current = null;
  }, [nudge]);
  const realtimeBranch = snapshot.queue?.branch.id ?? null;
  const filter = realtimeBranch ? `restaurant_id=eq.${realtimeBranch}` : undefined;
  useSupabaseRealtime({ table: "orders", filter, enabled: Boolean(filter), onInsert: nudge, onUpdate: nudge, onDelete: nudge });
  useSupabaseRealtime({ table: "order_items", filter, enabled: Boolean(filter), onInsert: nudge, onUpdate: nudge, onDelete: nudge });

  const clearMarks = useCallback(() => {
    setSnapshot((current) => ({ ...current, unseen: new Set(), events: [], switchedFrom: null }));
  }, []);

  return useMemo(() => ({ ...snapshot, reconcile, clearMarks }), [snapshot, reconcile, clearMarks]);
}

export function isStale(state: Pick<BranchOrderQueueState, "receivedAt" | "failedAt">, now: number): boolean {
  if (state.failedAt) return true;
  return state.receivedAt !== null && now - state.receivedAt > QUEUE_STALE_MS;
}
