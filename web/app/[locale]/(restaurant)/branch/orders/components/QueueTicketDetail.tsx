"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { QueueOrder, QueueOrderStatus } from "@/shared/types/order-queue";
import { formatMoney, orderAmount } from "@/lib/utils/order-queue";
import { LineDescription, LineState, formatTime } from "./QueueTicket";
import styles from "../orders-queue.module.css";

type Closing = "completed" | "canceled";
export type StatusResult = { kind: "saved"; status: QueueOrderStatus } | { kind: "failed" } | { kind: "unconfirmed" };

export function QueueTicketDetail({
  order,
  locale,
  currency,
  timezone,
  actionsDisabled,
  onClose,
  onCloseTicket,
}: {
  order: QueueOrder | null;
  locale: string;
  currency: string;
  timezone: string;
  actionsDisabled: boolean;
  onClose: () => void;
  onCloseTicket: (order: QueueOrder, status: Closing) => Promise<StatusResult>;
}) {
  const t = useTranslations("owner.orders.queue");
  const [confirming, setConfirming] = useState<Closing | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<StatusResult | null>(null);

  useEffect(() => {
    setConfirming(null);
    setResult(null);
    setSaving(false);
  }, [order?.id]);

  if (!order) return null;
  const table = order.table?.name ?? t("no_table");
  const amount = formatMoney(orderAmount(order), currency, locale);
  const isOpen = order.status === "new" || order.status === "serving";

  const submit = async (status: Closing) => {
    setSaving(true);
    setResult(null);
    const outcome = await onCloseTicket(order, status);
    setSaving(false);
    setResult(outcome);
    if (outcome.kind !== "failed") setConfirming(null);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="branch-route-surface max-h-[88vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {table} · #{order.id.slice(-6)}
          </DialogTitle>
          <DialogDescription>{t(`ticket.${order.status}`)}</DialogDescription>
        </DialogHeader>
        <div className={`${styles.root} ${styles.dialog}`}>
          <dl>
            <dt>{t("detail.opened")}</dt>
            <dd>
              {new Date(order.created_at).toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: timezone })}{" "}
              {formatTime(order.created_at, locale, timezone)}
            </dd>
            {order.guest_count ? (
              <>
                <dt>{t("detail.guests")}</dt>
                <dd>{t("guests", { count: order.guest_count })}</dd>
              </>
            ) : null}
            <dt>{t("detail.total")}</dt>
            <dd>{amount}</dd>
          </dl>
          <p className={styles.hint}>{t("detail.amount_note")}</p>

          <section aria-label={t("detail.dishes")}>
            {order.lines.length === 0 ? (
              <p className={styles.empty}>{t("no_dishes")}</p>
            ) : (
              <ul className={`${styles.lines} ${styles.ticket}`}>
                {order.lines.map((line) => (
                  <li key={line.id} className={`${styles.line} ${line.status === "canceled" ? styles.lineCanceled : ""}`}>
                    <span className={styles.qty}>{line.quantity}×</span>
                    <div className={styles.lineBody}>
                      <LineDescription line={line} locale={locale} />
                      <div className={styles.lineFoot}>
                        <LineState status={line.status} />
                        <span>{formatMoney(line.price_at_order * line.quantity, currency, locale)}</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {result ? (
            <p
              className={styles.outcome}
              data-kind={result.kind === "saved" ? "saved" : "unconfirmed"}
              role={result.kind === "saved" ? "status" : "alert"}
            >
              {result.kind === "saved"
                ? t("detail.status_saved", { table, status: t(`ticket.${result.status}`) })
                : result.kind === "failed"
                  ? t("detail.status_failed", { table })
                  : t("outcome_unconfirmed")}
            </p>
          ) : null}

          {isOpen && confirming ? (
            <div className={styles.confirm} role="alertdialog" aria-label={t(confirming === "completed" ? "detail.close_ticket" : "detail.cancel_ticket")}>
              <p>
                {confirming === "completed"
                  ? t("detail.confirm_close", { table, amount })
                  : t("detail.confirm_cancel", { table })}
              </p>
              <div className={styles.dialogActions}>
                <button type="button" className={styles.button} onClick={() => setConfirming(null)} disabled={saving}>
                  {t("detail.keep_open")}
                </button>
                <button
                  type="button"
                  className={confirming === "completed" ? styles.primary : `${styles.button} ${styles.danger}`}
                  onClick={() => submit(confirming)}
                  disabled={saving || actionsDisabled}
                  aria-busy={saving}
                >
                  {saving ? t("saving") : t(confirming === "completed" ? "detail.close_ticket" : "detail.cancel_ticket")}
                </button>
              </div>
            </div>
          ) : null}

          {isOpen && !confirming ? (
            <div className={styles.dialogActions}>
              <button
                type="button"
                className={`${styles.button} ${styles.danger}`}
                onClick={() => setConfirming("canceled")}
                disabled={actionsDisabled}
              >
                {t("detail.cancel_ticket")}
              </button>
              <button type="button" className={styles.primary} onClick={() => setConfirming("completed")} disabled={actionsDisabled}>
                {t("detail.close_ticket")}
              </button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
