"use client";

import { memo } from "react";
import { useTranslations } from "next-intl";
import type { QueueLine, QueueLineStatus, QueueOrder } from "@/shared/types/order-queue";
import {
  formatMoney,
  localized,
  minutesSince,
  nextLineStatus,
  orderAmount,
  ticketNextStep,
  type ActionableStatus,
} from "@/lib/utils/order-queue";
import styles from "../orders-queue.module.css";

export type TicketOutcome =
  | { kind: "saved"; count: number; state: QueueLineStatus; ahead?: number }
  | { kind: "partial"; done: number; total: number; remaining: QueueLine[] }
  | { kind: "unconfirmed" }
  | { kind: "not_sent" }
  | { kind: "gone" };

/** Tickets older than this many minutes show their age as late. */
const LATE_MINUTES = 20;

export function useAgeLabel() {
  const t = useTranslations("owner.orders.queue");
  return (minutes: number) => {
    if (minutes < 1) return t("age_now");
    if (minutes < 60) return t("age_minutes", { minutes });
    return t("age_hours", { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  };
}

export function LineState({ status }: { status: QueueLineStatus }) {
  const t = useTranslations("owner.orders.queue");
  return (
    <span className={styles.state} data-state={status}>
      {t(`stage.${status}`)}
    </span>
  );
}

export function LineDescription({ line, locale }: { line: QueueLine; locale: string }) {
  const t = useTranslations("owner.orders.queue");
  const toppings = line.toppings.map((topping) => localized(topping, locale)).filter(Boolean);
  return (
    <>
      <p className={styles.dish}>
        {localized(line.menu_item, locale) || "—"}
        {line.size ? <span className={styles.size}> · {localized(line.size, locale)}</span> : null}
      </p>
      {toppings.length > 0 ? <p className={styles.mods}>+ {toppings.join(", ")}</p> : null}
      {line.notes ? (
        <p className={styles.note}>
          <span>{t("note_label")}</span>
          {line.notes}
        </p>
      ) : null}
    </>
  );
}

export function LineAction({
  line,
  disabled,
  pending,
  onAdvance,
}: {
  line: QueueLine;
  disabled: boolean;
  pending: boolean;
  onAdvance: (line: QueueLine, to: QueueLineStatus) => void;
}) {
  const t = useTranslations("owner.orders.queue");
  const next = nextLineStatus(line.status);
  if (!next) return null;
  const label = t(`action.${line.status as ActionableStatus}`);
  return (
    <button
      type="button"
      className={`${styles.button} ${styles.compact}`}
      disabled={disabled || pending}
      aria-busy={pending}
      onClick={() => onAdvance(line, next)}
    >
      {pending ? t("saving") : label}
    </button>
  );
}

interface QueueTicketProps {
  order: QueueOrder;
  lines: QueueLine[];
  locale: string;
  currency: string;
  today: string;
  timezone: string;
  now: number;
  unseen: Set<string>;
  pending: Map<string, QueueLineStatus>;
  outcome?: TicketOutcome;
  actionsDisabled: boolean;
  onAdvance: (order: QueueOrder, lines: QueueLine[], to: QueueLineStatus) => void;
  onOpen: (order: QueueOrder) => void;
}

function QueueTicketView({
  order,
  lines,
  locale,
  currency,
  today,
  timezone,
  now,
  unseen,
  pending,
  outcome,
  actionsDisabled,
  onAdvance,
  onOpen,
}: QueueTicketProps) {
  const t = useTranslations("owner.orders.queue");
  const ageLabel = useAgeLabel();
  const table = order.table?.name ?? t("no_table");
  const isOpen = order.status === "new" || order.status === "serving";
  const minutes = minutesSince(order.created_at, now);
  const openedEarlier = isOpen && dateInZone(order.created_at, timezone) < today;
  const step = isOpen ? ticketNextStep(lines) : null;
  const fresh = lines.some((line) => unseen.has(line.id));
  const busy = lines.some((line) => pending.has(line.id));

  return (
    <li className={`${styles.ticket} ${fresh ? styles.ticketFresh : ""}`} aria-label={table}>
      <div className={styles.ticketHead}>
        <h3 className={styles.tableName}>{table}</h3>
        {isOpen ? (
          <span className={`${styles.age} ${minutes >= LATE_MINUTES ? styles.ageLate : ""}`}>{ageLabel(minutes)}</span>
        ) : (
          <span className={styles.state} data-state={order.status}>
            {t(`ticket.${order.status}`)}
          </span>
        )}
        <div className={styles.meta}>
          <span>{formatTime(order.created_at, locale, timezone)}</span>
          {openedEarlier ? <span>{t("opened_on", { date: formatDay(order.created_at, locale, timezone) })}</span> : null}
          {order.guest_count ? <span>{t("guests", { count: order.guest_count })}</span> : null}
          <span>#{order.id.slice(-6)}</span>
        </div>
      </div>

      {lines.length === 0 ? (
        <p className={styles.empty}>{t("no_dishes")}</p>
      ) : (
        <ul className={styles.lines}>
          {lines.map((line) => (
            <li
              key={line.id}
              className={`${styles.line} ${unseen.has(line.id) ? styles.lineFresh : ""} ${
                line.status === "canceled" ? styles.lineCanceled : ""
              }`}
            >
              <span className={styles.qty}>{line.quantity}×</span>
              <div className={styles.lineBody}>
                <LineDescription line={line} locale={locale} />
                <div className={styles.lineFoot}>
                  <span className={styles.controlRow}>
                    <LineState status={line.status} />
                    {unseen.has(line.id) ? <span className={styles.justIn}>{t("just_in")}</span> : null}
                  </span>
                  {isOpen ? (
                    <LineAction
                      line={line}
                      disabled={actionsDisabled || busy}
                      pending={pending.has(line.id)}
                      onAdvance={(target, to) => onAdvance(order, [target], to)}
                    />
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className={styles.ticketFoot}>
        {outcome ? <OutcomeNote outcome={outcome} locale={locale} /> : null}
        {step && step.lines.length > 1 ? (
          <button
            type="button"
            className={styles.primary}
            disabled={actionsDisabled || busy}
            aria-busy={busy}
            onClick={() => onAdvance(order, step.lines, step.to)}
          >
            {busy ? t("saving") : t(`group.${step.from}`, { count: step.lines.reduce((sum, line) => sum + line.quantity, 0), table })}
          </button>
        ) : null}
        <div className={styles.footRow}>
          <span className={styles.amount}>{formatMoney(orderAmount(order), currency, locale)}</span>
          <button type="button" className={`${styles.ghost} ${styles.compact}`} onClick={() => onOpen(order)}>
            {t("details")}
          </button>
        </div>
      </div>
    </li>
  );
}

export const QueueTicket = memo(QueueTicketView);

export function OutcomeNote({ outcome, locale }: { outcome: TicketOutcome; locale: string }) {
  const t = useTranslations("owner.orders.queue");
  if (outcome.kind === "saved") {
    return (
      <p className={styles.outcome} data-kind="saved" role="status">
        {[
          outcome.count > 0 ? t("outcome_saved", { count: outcome.count, state: t(`stage.${outcome.state}`) }) : null,
          outcome.ahead ? t("outcome_ahead", { count: outcome.ahead }) : null,
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
    );
  }
  if (outcome.kind === "partial") {
    return (
      <div className={styles.outcome} data-kind="partial" role="alert">
        <span>{t("outcome_partial", { done: outcome.done, total: outcome.total })}</span>
        <ul>
          {outcome.remaining.map((line) => (
            <li key={line.id}>
              {t("remaining_line", {
                dish: `${line.quantity} × ${localized(line.menu_item, locale)}`,
                state: t(`stage.${line.status}`),
              })}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <p className={styles.outcome} data-kind={outcome.kind} role="alert">
      {t(`outcome_${outcome.kind}`)}
    </p>
  );
}

export function formatTime(iso: string, locale: string, timeZone: string): string {
  return new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone });
}

export function formatDay(iso: string, locale: string, timeZone: string): string {
  return new Date(iso).toLocaleDateString(locale, { month: "short", day: "numeric", timeZone });
}

/** YYYY-MM-DD of an instant in the branch timezone. */
export function dateInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
