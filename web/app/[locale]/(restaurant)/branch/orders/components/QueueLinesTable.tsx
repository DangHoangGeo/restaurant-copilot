"use client";

import { useTranslations } from "next-intl";
import type { QueueLine, QueueLineStatus, QueueOrder } from "@/shared/types/order-queue";
import { minutesSince } from "@/lib/utils/order-queue";
import { LineAction, LineDescription, LineState, formatTime, useAgeLabel } from "./QueueTicket";
import styles from "../orders-queue.module.css";

export function QueueLinesTable({
  rows,
  locale,
  timezone,
  now,
  unseen,
  pending,
  actionsDisabled,
  onAdvance,
}: {
  rows: Array<{ line: QueueLine; order: QueueOrder }>;
  locale: string;
  timezone: string;
  now: number;
  unseen: Set<string>;
  pending: Map<string, QueueLineStatus>;
  actionsDisabled: boolean;
  onAdvance: (order: QueueOrder, lines: QueueLine[], to: QueueLineStatus) => void;
}) {
  const t = useTranslations("owner.orders.queue");
  const ageLabel = useAgeLabel();
  return (
    <table className={styles.lineTable}>
      <thead>
        <tr>
          <th scope="col">{t("col.time")}</th>
          <th scope="col">{t("col.table")}</th>
          <th scope="col">{t("col.dish")}</th>
          <th scope="col">{t("col.state")}</th>
          <th scope="col">{t("col.action")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ line, order }) => (
          <tr key={line.id} data-fresh={unseen.has(line.id)}>
            <td className={styles.timeCell}>
              {formatTime(line.created_at, locale, timezone)}
              <br />
              <small>{ageLabel(minutesSince(line.created_at, now))}</small>
            </td>
            <td className={styles.tableCell}>{order.table?.name ?? t("no_table")}</td>
            <td className={styles.dishCell}>
              <div className={styles.dishGrid}>
                <span className={styles.qty}>{line.quantity}×</span>
                <div className={styles.lineBody}>
                  <LineDescription line={line} locale={locale} />
                </div>
              </div>
            </td>
            <td className={styles.stateCell}>
              <span className={styles.controlRow}>
                <LineState status={line.status} />
                {unseen.has(line.id) ? <span className={styles.justIn}>{t("just_in")}</span> : null}
              </span>
            </td>
            <td className={styles.actionCell}>
              <LineAction
                line={line}
                disabled={actionsDisabled}
                pending={pending.has(line.id)}
                onAdvance={(target, to) => onAdvance(order, [target], to)}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
