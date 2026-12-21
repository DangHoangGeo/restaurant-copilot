"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { ControlWorkspace } from "@/lib/server/control/workspace";
import { BranchScopedLinkButton } from "./branch-scoped-link-button";
import styles from "./owner.module.css";

export type Summary = Pick<ControlWorkspace, "branches" | "month" | "access">;

export function money(amount: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    amount,
  );
}

export function period(month: Summary["month"], locale: string) {
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(Date.UTC(month.year, month.month - 1, 1));
}

export function BranchComparison({
  data,
  currency,
  full = false,
}: {
  data: Summary;
  currency: string;
  full?: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations("owner.control.overview");
  const w = useTranslations("owner.control.workspace");
  const [switching, setSwitching] = useState(false);
  const { branches, access } = data;
  const rows = branches
    .slice()
    .sort(
      (a, b) =>
        (b.open ?? 0) - (a.open ?? 0) || a.name.localeCompare(b.name, locale),
    );
  const showAll = full || !access.restaurants;
  const amount = (n: number) => money(n, currency, locale);

  return (
    <section className={styles.branches}>
      {!full && (
        <div className={styles.sectionHead}>
          <h2>
            {t("sections.branchKicker")} <span>{branches.length}</span>
          </h2>
          {access.restaurants && (
            <Link href={`/${locale}/control/restaurants`}>
              {t("sections.viewAll")} <ChevronRight size={16} />
            </Link>
          )}
        </div>
      )}
      {!branches.length ? (
        <p className={styles.quiet}>
          {t("empty.noBranchesTitle")} {t("empty.noBranchesBody")}
        </p>
      ) : (
        <table className={styles.table}>
          <caption className="sr-only">{t("branchPerformanceTitle")}</caption>
          <thead>
            <tr>
              <th>{t("tables.branch")}</th>
              {access.restaurants && <th>{t("openOrders")}</th>}
              {access.employees && (
                <th className={styles.extra}>{t("sections.teamKicker")}</th>
              )}
              {access.income && <th>{t("tables.monthRevenue")}</th>}
              {access.spending && (
                <th className={styles.extra}>{t("tables.monthCosts")}</th>
              )}
              {access.income && access.spending && (
                <th className={styles.extra}>{t("tables.grossProfit")}</th>
              )}
              {access.finance && (
                <th className={styles.extra}>{t("tables.close")}</th>
              )}
              {access.restaurants && (
                <th>
                  <span className="sr-only">{w("operate")}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, showAll ? undefined : 10).map((branch) => {
              const identity = (
                <>
                  <strong>{branch.name}</strong>
                  {access.restaurants && <ChevronRight aria-hidden size={16} />}
                </>
              );
              return (
                <tr key={branch.id}>
                  <th
                    scope="row"
                    className={access.restaurants ? styles.shop : undefined}
                  >
                    {access.restaurants ? (
                      <Link
                        href={`/${locale}/control/restaurants/${branch.id}`}
                      >
                        {identity}
                      </Link>
                    ) : (
                      identity
                    )}
                    {branch.code && (
                      <small>
                        {branch.code}
                        {branch.onboarded === false && <em> · {w("setup")}</em>}
                      </small>
                    )}
                  </th>
                  {branch.open !== null && (
                    <td className={styles.open}>
                      <span className={styles.mobile}>
                        {w("orders", { count: branch.open })}
                      </span>
                      <span className={styles.wide}>{branch.open}</span>
                    </td>
                  )}
                  {branch.staff !== null && (
                    <td className={styles.extra}>{branch.staff}</td>
                  )}
                  {branch.revenue !== null && (
                    <td className={styles.sales}>
                      <span className={styles.mobile}>
                        {t("tables.monthRevenue")}{" "}
                      </span>
                      {amount(branch.revenue)}
                    </td>
                  )}
                  {branch.costs !== null && (
                    <td className={styles.extra}>{amount(branch.costs)}</td>
                  )}
                  {branch.profit !== null && (
                    <td className={styles.extra}>{amount(branch.profit)}</td>
                  )}
                  {branch.closed !== null && (
                    <td className={styles.extra}>
                      {branch.closed ? t("status.closed") : t("status.open")}
                    </td>
                  )}
                  {access.restaurants && (
                    <td className={styles.operation}>
                      <BranchScopedLinkButton
                        restaurantId={branch.id}
                        name={branch.name}
                        busy={switching}
                        onBusy={setSwitching}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function MonthSummary({
  data,
  currency,
}: {
  data: Summary;
  currency: string;
}) {
  const t = useTranslations("owner.control.overview");
  const w = useTranslations("owner.control.workspace");
  const locale = useLocale();
  const { month, branches, access } = data;
  if (!branches.length || !access.finance) return null;
  return (
    <section className={styles.month}>
      <div className={styles.sectionHead}>
        <h2>{period(month, locale)}</h2>
        <small>{w("live")}</small>
      </div>
      <dl>
        {month.sales !== null && (
          <div>
            <dt>{t("tooltips.revenue")}</dt>
            <dd>{money(month.sales, currency, locale)}</dd>
          </div>
        )}
        {month.costs !== null && (
          <div>
            <dt>{w(access.shared ? "companyCosts" : "branchCosts")}</dt>
            <dd>{money(month.costs, currency, locale)}</dd>
          </div>
        )}
        {month.profit !== null && (
          <div>
            <dt>{t("tooltips.grossProfit")}</dt>
            <dd>{money(month.profit, currency, locale)}</dd>
          </div>
        )}
        <div>
          <dt>{t("monthCloseStatus")}</dt>
          <dd>
            {t("branchesClosed", {
              closed: month.closed!,
              total: branches.length,
            })}
          </dd>
        </div>
      </dl>
    </section>
  );
}
