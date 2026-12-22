"use client";

import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { AuthCard } from "./AuthCard";
import { AuthNotice } from "./AuthNotice";
import styles from "./auth.module.css";

export type ApprovalState = "received" | "pending" | "rejected" | "suspended";

interface ApprovalStatusProps {
  state: ApprovalState;
  /** Company address, shown so the owner can check they applied for the right one. */
  subdomain?: string;
  /** When sign-in last read the real status, in epoch milliseconds. */
  checkedAt?: number;
}

const SUPPORT = "support@coorder.ai";

/**
 * Tells an owner where their application stands. The status is only read when
 * they sign in, so the page says so and never claims an email is on its way.
 */
export function ApprovalStatus({
  state,
  subdomain,
  checkedAt,
}: ApprovalStatusProps) {
  const t = useTranslations("auth.pendingApproval");
  const locale = useLocale();
  const format = useFormatter();
  const waiting = state === "received" || state === "pending";
  const steps = ["sent", "review", "setup"] as const;

  return (
    <AuthCard title={t(`${state}Title`)} description={t(`${state}Message`)}>
      {checkedAt !== undefined && (
        <AuthNotice tone={waiting ? "wait" : "error"}>
          <span suppressHydrationWarning>
            {t("checkedAt", {
              time: format.dateTime(new Date(checkedAt), {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              }),
            })}
          </span>
        </AuthNotice>
      )}
      {waiting && (
        <ol className={styles.steps}>
          {steps.map((step, index) => {
            const status = index === 0 ? "done" : index === 1 ? "now" : "next";
            return (
              <li
                key={step}
                data-state={status}
                aria-current={status === "now" ? "step" : undefined}
              >
                <span className={styles.dot} aria-hidden="true">
                  {status === "done" ? "✓" : index + 1}
                </span>
                <div>
                  <strong>{t(`steps.${step}`)}</strong>
                  <small>{t(`steps.${step}Detail`)}</small>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {subdomain && (
        <dl className={styles.facts}>
          <div>
            <dt>{t("companyAddress")}</dt>
            <dd>{subdomain}.coorder.ai</dd>
          </div>
        </dl>
      )}
      <div className={styles.stack} style={{ gap: 10 }}>
        {waiting ? (
          <Link href={`/${locale}/login`} className={styles.primary}>
            {t("checkStatus")}
          </Link>
        ) : (
          <a href={`mailto:${SUPPORT}`} className={styles.primary}>
            {t("contactSupport")}
          </a>
        )}
        {waiting ? (
          <p className={styles.row}>
            {t("questions")}
            <a href={`mailto:${SUPPORT}`} className={styles.link}>
              {SUPPORT}
            </a>
          </p>
        ) : (
          <Link href={`/${locale}/login`} className={styles.secondary}>
            {t("checkStatus")}
          </Link>
        )}
      </div>
    </AuthCard>
  );
}
