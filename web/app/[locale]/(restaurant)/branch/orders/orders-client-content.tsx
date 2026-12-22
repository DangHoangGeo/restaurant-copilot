"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { useMutation } from "@/hooks";
import { isStale, useBranchOrderQueue } from "@/hooks/useBranchOrderQueue";
import type { QueueLine, QueueLineStatus, QueueOrder } from "@/shared/types/order-queue";
import type { Category } from "@/shared/types/menu";
import {
  activeFilterCount,
  filterTickets,
  groupOutcome,
  openLines,
  stageCounts,
  visibleLines,
  type QueueFilters,
  type QueueLayout,
  type StationFilter,
} from "@/lib/utils/order-queue";
import { QueueChanges, QueueControls, QueueStatus } from "./components/QueueToolbar";
import { QueueTicket, type TicketOutcome } from "./components/QueueTicket";
import { QueueLinesTable } from "./components/QueueLinesTable";
import { QueueTicketDetail, type StatusResult } from "./components/QueueTicketDetail";
import { NewOrderModal } from "./components/NewOrderModal";
import type { Table as TableType } from "./types";
import styles from "./orders-queue.module.css";

const STATION_KEY = "coorder.orders.stationFilter";
const LAYOUT_KEY = "coorder.orders.layout";
const SAVED_NOTE_MS = 6000;

type CreateData = { tables: TableType[]; categories: Category[] };

function patchJson(url: string, body: unknown) {
  return fetch(url, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function OrdersClientContent() {
  const t = useTranslations("owner.orders.queue");
  const tOrders = useTranslations("owner.orders");
  const params = useParams();
  const locale = (params.locale as string) || "en";
  const branchId = typeof params.branchId === "string" ? params.branchId : null;

  const [serviceDate, setServiceDate] = useState<string | null>(null);
  const queueState = useBranchOrderQueue({ branchId, serviceDate, locale });
  const { queue, reconcile } = queueState;

  const [filters, setFilters] = useState<QueueFilters>({ view: "open", station: "all", search: "" });
  const [layout, setLayout] = useState<QueueLayout>("tickets");
  const [now, setNow] = useState(() => Date.now());
  const [pending, setPending] = useState<Map<string, QueueLineStatus>>(new Map());
  const [outcomes, setOutcomes] = useState<Record<string, TicketOutcome>>({});
  const [detailId, setDetailId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createData, setCreateData] = useState<CreateData | null>(null);
  const [createError, setCreateError] = useState(false);
  const [selectedTable, setSelectedTable] = useState("");
  const timers = useRef(new Map<string, number>());

  // Restore per-device preferences.
  useEffect(() => {
    const station = window.localStorage.getItem(STATION_KEY);
    if (station === "all" || station === "food" || station === "drink" || station === "other") {
      setFilters((current) => ({ ...current, station: station as StationFilter }));
    }
    const savedLayout = window.localStorage.getItem(LAYOUT_KEY);
    if (savedLayout === "tickets" || savedLayout === "lines") setLayout(savedLayout);
  }, []);
  useEffect(() => window.localStorage.setItem(STATION_KEY, filters.station), [filters.station]);
  useEffect(() => window.localStorage.setItem(LAYOUT_KEY, layout), [layout]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 15_000);
    const timerMap = timers.current;
    return () => {
      window.clearInterval(interval);
      timerMap.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // A branch or date change drops write feedback from the previous scope.
  const scopeKey = queue ? `${queue.branch.id}|${queue.service_date}` : "";
  useEffect(() => {
    setOutcomes({});
    setPending(new Map());
    setDetailId(null);
    setCreateData(null);
  }, [scopeKey]);

  const stale = isStale(queueState, now);
  const actionsDisabled = stale || queueState.state !== "ready";

  const setOutcome = useCallback((orderId: string, outcome: TicketOutcome | null) => {
    const existing = timers.current.get(orderId);
    if (existing) window.clearTimeout(existing);
    timers.current.delete(orderId);
    setOutcomes((current) => {
      const next = { ...current };
      if (outcome) next[orderId] = outcome;
      else delete next[orderId];
      return next;
    });
    if (outcome?.kind === "saved") {
      timers.current.set(
        orderId,
        window.setTimeout(() => {
          timers.current.delete(orderId);
          setOutcomes((current) => {
            if (current[orderId] !== outcome) return current;
            const next = { ...current };
            delete next[orderId];
            return next;
          });
        }, SAVED_NOTE_MS),
      );
    }
  }, []);

  /**
   * Moves every line of one action in a single request that states the step
   * each line was shown at, so the server skips a line another screen already
   * moved. Feedback comes only from the reconciled read that follows, so a
   * dropped reply never shows success.
   */
  const advance = useCallback(
    async (order: QueueOrder, lines: QueueLine[], to: QueueLineStatus) => {
      const scopeBranch = queue?.branch.id;
      if (!scopeBranch) return;
      const requested = new Map(lines.map((line) => [line.id, to] as const));
      setOutcome(order.id, null);
      setPending((current) => new Map([...current, ...requested]));
      let refused = false;
      try {
        const response = await patchJson("/api/v1/owner/orders/queue/lines", {
          branch_id: scopeBranch,
          to,
          lines: lines.map((line) => ({ id: line.id, from: line.status })),
        });
        // A 4xx is a decision not to write. Anything else is settled by the read.
        refused = response.status >= 400 && response.status < 500;
      } catch {
        refused = false;
      }
      const fresh = await reconcile();
      setPending((current) => {
        const next = new Map(current);
        requested.forEach((_, id) => next.delete(id));
        return next;
      });
      if (!fresh || fresh.branch.id !== scopeBranch) {
        setOutcome(order.id, { kind: refused ? "not_sent" : "unconfirmed" });
        return;
      }
      const { confirmed, remaining } = groupOutcome(fresh, requested);
      const stillOpen = fresh.open.some((ticket) => ticket.id === order.id);
      if (!stillOpen && remaining.length === 0 && confirmed.length < requested.size) {
        setOutcome(order.id, { kind: "gone" });
      } else if (remaining.length === 0) {
        const atStep = confirmed.filter((line) => line.status === to);
        setOutcome(order.id, {
          kind: "saved",
          state: to,
          count: atStep.reduce((sum, line) => sum + line.quantity, 0),
          ahead: confirmed.filter((line) => line.status !== to).reduce((sum, line) => sum + line.quantity, 0),
        });
      } else {
        const portions = (list: { quantity: number }[]) =>
          list.reduce((sum, line) => sum + line.quantity, 0);
        const done = portions(confirmed);
        setOutcome(order.id, {
          kind: "partial",
          done,
          total: done + portions(remaining),
          remaining,
        });
      }
    },
    [queue?.branch.id, reconcile, setOutcome],
  );

  const closeTicket = useCallback(
    async (order: QueueOrder, status: "completed" | "canceled"): Promise<StatusResult> => {
      const scopeBranch = queue?.branch.id;
      let accepted = false;
      try {
        accepted = (await patchJson(`/api/v1/owner/orders/${order.id}/status`, { status })).ok;
      } catch {
        accepted = false;
      }
      const fresh = await reconcile();
      if (!fresh || fresh.branch.id !== scopeBranch) return { kind: "unconfirmed" };
      if (fresh.open.some((ticket) => ticket.id === order.id)) return accepted ? { kind: "unconfirmed" } : { kind: "failed" };
      const closed = fresh.closed.find((ticket) => ticket.id === order.id);
      if (closed && closed.status !== status) return { kind: "saved", status: closed.status };
      // The read shows this ticket closed that way, whoever closed it.
      return accepted || closed ? { kind: "saved", status } : { kind: "unconfirmed" };
    },
    [queue?.branch.id, reconcile],
  );

  const createOrder = useMutation<unknown, unknown>({
    endpoint: "/api/v1/owner/orders",
    method: "POST",
    onSuccess: () => {
      toast.success(tOrders("orderCreated"));
      setCreateOpen(false);
      setSelectedTable("");
      void reconcile();
    },
    onError: () => {
      toast.error(tOrders("orderCreationFailed"));
    },
  });

  const openCreate = useCallback(async () => {
    setCreateOpen(true);
    if (createData || !queue) return;
    setCreateError(false);
    try {
      const [tablesResponse, menuResponse] = await Promise.all([
        fetch("/api/v1/owner/tables", { credentials: "include", cache: "no-store" }),
        fetch(
          `/api/v1/owner/categories?branchId=${encodeURIComponent(queue.branch.id)}&include=items,sizes,toppings&pageSize=200`,
          { credentials: "include", cache: "no-store" },
        ),
      ]);
      if (!tablesResponse.ok || !menuResponse.ok) throw new Error("load");
      const tablesBody = (await tablesResponse.json()) as { data?: { tables?: TableType[] } };
      const menuBody = (await menuResponse.json()) as { data?: { categories?: Category[] } };
      setCreateData({ tables: tablesBody.data?.tables ?? [], categories: menuBody.data?.categories ?? [] });
    } catch {
      setCreateError(true);
    }
  }, [createData, queue]);

  const visible = useMemo(() => (queue ? filterTickets(queue, filters) : []), [queue, filters]);
  const counts = useMemo(
    () => stageCounts((queue?.open ?? []).flatMap((order) => visibleLines(order, filters.station))),
    [queue, filters.station],
  );
  const lineRows = useMemo(() => openLines(visible, filters.station), [visible, filters.station]);
  const detail = useMemo(
    () => (detailId && queue ? [...queue.open, ...queue.closed].find((order) => order.id === detailId) ?? null : null),
    [detailId, queue],
  );

  const header = (
    <header className={styles.header}>
      <div className={styles.heading}>
        <h1>{t("title")}</h1>
        {queue ? (
          <span className={styles.scope}>
            {t("branch_scope")} · <b>{queue.branch.name}</b>
          </span>
        ) : null}
      </div>
      {queue ? (
        <button type="button" className={styles.primary} onClick={() => void openCreate()}>
          <Plus aria-hidden size={18} />
          {t("new_order")}
        </button>
      ) : null}
    </header>
  );

  if (!queue) {
    return (
      <div className={styles.root}>
        {header}
        {queueState.state === "loading" ? (
          <div className={styles.skeleton} aria-busy="true" aria-label={t("loading")}>
            <div />
            <div />
          </div>
        ) : queueState.state === "denied" ? (
          <section className={styles.stateCard} data-tone="alert">
            <h2>{t("denied_title")}</h2>
            <p>{t("denied_body")}</p>
          </section>
        ) : queueState.state === "scope_changed" ? (
          <section className={styles.stateCard} data-tone="alert">
            <h2>{t("scope_title")}</h2>
            <p>{t("scope_body")}</p>
            <a
              className={styles.primary}
              href={branchId ? `/${locale}/branch/${encodeURIComponent(branchId)}/orders` : `/${locale}/branch/orders`}
            >
              {t("scope_reopen")}
            </a>
          </section>
        ) : (
          <section className={styles.stateCard} data-tone="alert" role="alert">
            <h2>{t("unavailable_title")}</h2>
            <p>{t("unavailable_body")}</p>
            <button type="button" className={styles.primary} onClick={() => void reconcile()} disabled={queueState.reconciling}>
              {queueState.reconciling ? t("updating") : t("retry")}
            </button>
          </section>
        )}
      </div>
    );
  }

  const source = filters.view === "open" ? queue.open : queue.closed;
  const filterCount = activeFilterCount(filters, queue.service_date, queue.today);
  const hidden = source.length - visible.length;
  const serviceLabel = new Date(`${queue.service_date}T12:00:00Z`).toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const effectiveLayout: QueueLayout = filters.view === "open" ? layout : "tickets";

  return (
    <div className={styles.root}>
      {header}
      <QueueStatus
        locale={locale}
        timezone={queue.branch.timezone}
        receivedAt={queueState.receivedAt}
        reconciling={queueState.reconciling}
        stale={stale}
        counts={counts}
        openTables={queue.open.length}
        onRefresh={() => void reconcile()}
      />
      <QueueChanges
        newCount={queueState.unseen.size}
        events={queueState.events}
        switchedFrom={queueState.switchedFrom}
        branchName={queue.branch.name}
        onSeen={queueState.clearMarks}
      />
      <QueueControls
        queue={queue}
        locale={locale}
        filters={filters}
        layout={effectiveLayout}
        filterCount={filterCount}
        onFilters={setFilters}
        onLayout={setLayout}
        onServiceDate={(date) => {
          setServiceDate(date);
          if (date) setFilters((current) => ({ ...current, view: "closed" }));
        }}
      />
      {queue.truncated.open && filters.view === "open" ? (
        <p className={styles.notice}>{t("truncated", { count: queue.open.length })}</p>
      ) : null}

      {source.length === 0 ? (
        <section className={styles.stateCard}>
          <h2>{filters.view === "open" ? t("empty_open_title") : t("empty_closed_title", { date: serviceLabel })}</h2>
          {filters.view === "open" ? <p>{t("empty_open_body")}</p> : null}
        </section>
      ) : visible.length === 0 ? (
        <section className={styles.stateCard}>
          <h2>{t("no_match_title")}</h2>
          <p>{t("no_match_body", { count: hidden })}</p>
          <button
            type="button"
            className={styles.button}
            onClick={() => setFilters({ view: filters.view, station: "all", search: "" })}
          >
            {t("clear_filters")}
          </button>
        </section>
      ) : effectiveLayout === "lines" ? (
        lineRows.length === 0 ? (
          <section className={styles.stateCard}>
            <h2>{t("lines_empty")}</h2>
          </section>
        ) : (
          <QueueLinesTable
            rows={lineRows}
            locale={locale}
            timezone={queue.branch.timezone}
            now={now}
            unseen={queueState.unseen}
            pending={pending}
            actionsDisabled={actionsDisabled}
            onAdvance={advance}
          />
        )
      ) : (
        <ul className={styles.tickets} aria-label={t(`view.${filters.view}`)}>
          {visible.map((order) => (
            <QueueTicket
              key={order.id}
              order={order}
              lines={visibleLines(order, filters.station)}
              locale={locale}
              currency={queue.branch.currency}
              today={queue.today}
              timezone={queue.branch.timezone}
              now={now}
              unseen={queueState.unseen}
              pending={pending}
              outcome={outcomes[order.id]}
              actionsDisabled={actionsDisabled}
              onAdvance={advance}
              onOpen={(ticket) => setDetailId(ticket.id)}
            />
          ))}
        </ul>
      )}

      <QueueTicketDetail
        order={detail}
        locale={locale}
        currency={queue.branch.currency}
        timezone={queue.branch.timezone}
        actionsDisabled={actionsDisabled}
        onClose={() => setDetailId(null)}
        onCloseTicket={closeTicket}
      />

      <NewOrderModal
        key={createOpen ? "open" : "closed"}
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        tables={createData?.tables ?? []}
        categories={createData?.categories ?? []}
        loadState={createError ? "error" : createData ? "ready" : "loading"}
        currency={queue.branch.currency}
        selectedTable={selectedTable}
        onTableChange={setSelectedTable}
        onCreateOrder={(order) => void createOrder.mutate(order)}
        isCreating={createOrder.isLoading}
        locale={locale}
      />
    </div>
  );
}
