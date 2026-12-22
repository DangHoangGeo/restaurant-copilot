"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, RefreshCw, Search } from "lucide-react";
import type { BranchOrderQueue } from "@/shared/types/order-queue";
import type { QueueEvent, QueueFilters, QueueLayout, StageCounts, StationFilter } from "@/lib/utils/order-queue";
import styles from "../orders-queue.module.css";

const STATIONS: StationFilter[] = ["all", "food", "drink", "other"];

function clock(ms: number | null, locale: string, timeZone: string) {
  if (!ms) return "";
  return new Date(ms).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone });
}

export function QueueStatus({
  locale,
  timezone,
  receivedAt,
  reconciling,
  stale,
  counts,
  openTables,
  onRefresh,
}: {
  locale: string;
  timezone: string;
  receivedAt: number | null;
  reconciling: boolean;
  stale: boolean;
  counts: StageCounts;
  openTables: number;
  onRefresh: () => void;
}) {
  const t = useTranslations("owner.orders.queue");
  const time = clock(receivedAt, locale, timezone);
  return (
    <div className={styles.sticky}>
      {stale ? (
        <div className={styles.alert} role="alert">
          <div className={styles.alertRow}>
            <strong>{time ? t("stale_title", { time }) : t("stale_never")}</strong>
            <button type="button" className={`${styles.button} ${styles.compact}`} onClick={onRefresh} disabled={reconciling}>
              <RefreshCw aria-hidden className={reconciling ? styles.spin : undefined} size={16} />
              {reconciling ? t("updating") : t("retry")}
            </button>
          </div>
          <p>{t("stale_body")}</p>
        </div>
      ) : null}
      <div className={styles.status}>
        <span className={styles.fresh} aria-live="polite">
          <span className={`${styles.dot} ${reconciling || stale ? styles.dotBusy : ""}`} aria-hidden />
          {reconciling ? t("updating") : time ? t("updated_at", { time }) : t("loading")}
        </span>
        <ul className={styles.counts} aria-label={t("summary_open")}>
          <li>
            {t("summary_open")} <b>{openTables}</b>
          </li>
          {(["new", "preparing", "ready"] as const).map((stage) => (
            <li key={stage}>
              {t(`stage.${stage}`)} <b>{counts[stage]}</b>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className={`${styles.ghost} ${styles.compact}`}
          onClick={onRefresh}
          disabled={reconciling}
          aria-label={t("refresh")}
        >
          <RefreshCw aria-hidden className={reconciling ? styles.spin : undefined} size={16} />
          <span>{t("refresh")}</span>
        </button>
      </div>
    </div>
  );
}

export function QueueChanges({
  newCount,
  events,
  switchedFrom,
  branchName,
  onSeen,
}: {
  newCount: number;
  events: QueueEvent[];
  switchedFrom: string | null;
  branchName: string;
  onSeen: () => void;
}) {
  const t = useTranslations("owner.orders.queue");
  if (newCount === 0 && events.length === 0 && !switchedFrom) return null;
  const tableName = (event: QueueEvent) => event.table ?? t("no_table");
  return (
    <div className={styles.notice} role="status">
      {switchedFrom ? <p>{t("switched", { branch: branchName })}</p> : null}
      {newCount > 0 ? (
        <p>
          <strong>{t("changes_new", { count: newCount })}</strong>
        </p>
      ) : null}
      {events.length > 0 ? (
        <ul>
          {events.map((event) => (
            <li key={event.key}>
              {event.kind === "line_canceled"
                ? t("event_line_canceled", { table: tableName(event), dish: event.label })
                : t("event_ticket_closed", {
                    table: tableName(event),
                    status: t(
                      event.status === "completed"
                        ? "closed_completed"
                        : event.status === "canceled"
                          ? "closed_canceled"
                          : "closed_other",
                    ),
                  })}
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <button type="button" className={`${styles.button} ${styles.compact}`} onClick={onSeen}>
          {t("mark_seen")}
        </button>
      </div>
    </div>
  );
}

export function QueueControls({
  queue,
  locale,
  filters,
  layout,
  filterCount,
  onFilters,
  onLayout,
  onServiceDate,
}: {
  queue: BranchOrderQueue;
  locale: string;
  filters: QueueFilters;
  layout: QueueLayout;
  filterCount: number;
  onFilters: (next: QueueFilters) => void;
  onLayout: (layout: QueueLayout) => void;
  onServiceDate: (date: string | null) => void;
}) {
  const t = useTranslations("owner.orders.queue");
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const searchId = useId();
  const yesterday = shiftDate(queue.today, -1);
  const serviceLabel = new Date(`${queue.service_date}T12:00:00Z`).toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    weekday: "short",
    timeZone: "UTC",
  });
  const showDate = (date: string) => onServiceDate(date === queue.today ? null : date);

  return (
    <section className={styles.controls} aria-label={t("filters")}>
      <div className={styles.controlRow}>
        <div className={styles.segment} role="group" aria-label={t("view_label")}>
          {(["open", "closed"] as const).map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={filters.view === view}
              onClick={() => onFilters({ ...filters, view })}
            >
              {t(`view.${view}`)}
              <span className={styles.tally}>{view === "open" ? queue.open.length : queue.closed.length}</span>
            </button>
          ))}
        </div>
        <div className={styles.segment} role="group" aria-label={t("layout_label")}>
          {(["tickets", "lines"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={layout === value} onClick={() => onLayout(value)}>
              {t(`layout.${value}`)}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.controlRow}>
        <div className={styles.search}>
          <label htmlFor={searchId} className={styles.srOnly}>
            {t("search_label")}
          </label>
          <Search aria-hidden />
          <input
            id={searchId}
            type="search"
            inputMode="search"
            autoComplete="off"
            placeholder={t("search_placeholder")}
            value={filters.search}
            onChange={(event) => onFilters({ ...filters, search: event.target.value })}
          />
        </div>
        <button
          type="button"
          className={styles.button}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
        >
          {t("filters")}
          {filterCount > 0 ? <span className={styles.badge}>{filterCount}</span> : null}
          <ChevronDown aria-hidden size={16} style={{ transform: open ? "rotate(180deg)" : undefined }} />
        </button>
      </div>
      <p className={styles.filterSummary}>
        <span>
          <b>{t("service_day", { date: serviceLabel })}</b>
        </span>
        <span>{t(`station.${filters.station}`)}</span>
        <span>{t("filter_count", { count: filterCount })}</span>
      </p>
      {open ? (
        <div className={styles.panel} id={panelId}>
          <fieldset className={styles.field}>
            <legend>{t("station_label")}</legend>
            <div className={styles.chips}>
              {STATIONS.map((station) => (
                <button
                  key={station}
                  type="button"
                  aria-pressed={filters.station === station}
                  onClick={() => onFilters({ ...filters, station })}
                >
                  {t(`station.${station}`)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className={styles.field}>
            <legend>{t("date_pick")}</legend>
            <div className={styles.chips}>
              <button type="button" aria-pressed={queue.service_date === queue.today} onClick={() => showDate(queue.today)}>
                {t("date_today")}
              </button>
              <button type="button" aria-pressed={queue.service_date === yesterday} onClick={() => showDate(yesterday)}>
                {t("date_yesterday")}
              </button>
              <input
                className={styles.dateInput}
                type="date"
                aria-label={t("date_pick")}
                value={queue.service_date}
                max={queue.today}
                min={shiftDate(queue.today, -92)}
                onChange={(event) => event.target.value && showDate(event.target.value)}
              />
            </div>
            <p className={styles.hint}>{t("date_hint", { timezone: queue.branch.timezone })}</p>
          </fieldset>
          {filterCount > 0 ? (
            <div>
              <button
                type="button"
                className={styles.linkButton}
                onClick={() => {
                  onFilters({ view: "open", station: "all", search: "" });
                  onServiceDate(null);
                }}
              >
                {t("clear_filters")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
