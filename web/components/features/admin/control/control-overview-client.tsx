"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { ComponentType, ReactNode } from "react";
import { BarChart3, TrendingUp, Users, UtensilsCrossed } from "lucide-react";
import {
  BranchComparison,
  MonthSummary,
  money as fmt,
} from "./control-branches";
import styles from "./owner.module.css";
import type { ControlWorkspace } from "@/lib/server/control/workspace";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
interface ControlOverviewClientProps {
  data: ControlWorkspace;
  locale: string;
  currency: string;
}
function fmtCompact(amount: number, currency: string, locale: string) {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: currency === "JPY" ? 0 : 1,
    }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString()}`;
  }
}

function formatMonthLabel(yearMonth: string, locale: string) {
  const [year, month] = yearMonth.split("/").map(Number);
  if (!year || !month) return yearMonth;
  return new Intl.DateTimeFormat(locale, { month: "short" }).format(
    new Date(year, month - 1, 1),
  );
}

function Surface({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn(styles.surface, className)}>{children}</section>
  );
}

function ChartTooltip({
  label,
  rows,
}: {
  label: ReactNode;
  rows: Array<{ label: string; value: string; color: string }>;
}) {
  return (
    <div className="rounded-lg bg-[#120d08]/95 px-3 py-2 text-xs shadow-xl backdrop-blur-xl">
      <p className="font-semibold text-[#fff7e9]">{label}</p>
      <div className="mt-2 space-y-1">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex min-w-36 items-center gap-2 text-[#c9b7a0]"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: row.color }}
            />
            <span>{row.label}</span>
            <span className="ml-auto font-semibold text-[#fff7e9]">
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ControlOverviewClient({
  data,
  locale,
  currency,
}: ControlOverviewClientProps) {
  const appLocale = useLocale();
  const t = useTranslations("owner.control.overview");
  const localizedTrend = data.monthly_trend_6m.map((point) => ({
    ...point,
    localizedLabel: formatMonthLabel(point.yearMonth, locale),
  }));

  const w = useTranslations("owner.control.workspace");
  const date = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(data.date));
  const hasDaily = data.daily_revenue_30d.some((d) => d.orders || d.expenses);
  const hasMonthly = data.monthly_trend_6m.some(
    (d) => d.order_count || d.expenses,
  );
  const count = data.branches.length;
  return (
    <div className={styles.workspace}>
      <header className={styles.hero}>
        <p>
          <time dateTime={data.date}>{date}</time> · {data.timezone}
        </p>
        <h1>
          {count > 0 && data.today !== null
            ? w("todayRevenue")
            : t("priority.today")}
        </h1>
        {count > 0 && data.today !== null && (
          <strong>{fmt(data.today, currency, locale)}</strong>
        )}
        <div>
          {count > 0 && data.open !== null && (
            <span>{w("orders", { count: data.open })}</span>
          )}
          <span>{w("scope", { count })}</span>
        </div>
        {count > 0 && data.today !== null && (
          <small>{w("source", { currency })}</small>
        )}
      </header>
      <BranchComparison data={data} currency={currency} />
      <MonthSummary data={data} currency={currency} />
      {count > 0 &&
        data.access.income &&
        data.access.spending &&
        (hasDaily || hasMonthly ? (
          <div
            className={cn(
              "grid gap-4",
              hasDaily && hasMonthly && "xl:grid-cols-2",
            )}
          >
            {hasDaily && (
              <Surface className="p-4">
                <SectionTitle
                  kicker={t("sections.progressKicker")}
                  title={t("sections.progressTitle")}
                  icon={BarChart3}
                />
                <div className="mt-3 h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.daily_revenue_30d}>
                      <defs>
                        <linearGradient
                          id="dailyRevenue"
                          x1="0"
                          x2="0"
                          y1="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="#e9a35e"
                            stopOpacity={0.48}
                          />
                          <stop
                            offset="95%"
                            stopColor="#e9a35e"
                            stopOpacity={0.02}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        stroke="rgba(241,220,196,0.08)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date"
                        minTickGap={26}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: "#b89078", fontSize: 11 }}
                        tickFormatter={(value: string) => value.slice(5)}
                      />
                      <YAxis
                        width={52}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: "#b89078", fontSize: 11 }}
                        tickFormatter={(value: number) =>
                          fmtCompact(value, currency, locale)
                        }
                      />
                      <Tooltip
                        cursor={{ stroke: "rgba(233,163,94,0.28)" }}
                        content={({ active, payload, label }) =>
                          active && payload?.length ? (
                            <ChartTooltip
                              label={label}
                              rows={[
                                {
                                  label: t("tooltips.revenue"),
                                  value: fmt(
                                    Number(payload[0]?.value ?? 0),
                                    currency,
                                    locale,
                                  ),
                                  color: "#e9a35e",
                                },
                                {
                                  label: t("tooltips.expenses"),
                                  value: fmt(
                                    Number(payload[1]?.value ?? 0),
                                    currency,
                                    locale,
                                  ),
                                  color: "#97be73",
                                },
                              ]}
                            />
                          ) : null
                        }
                      />
                      <Area
                        isAnimationActive={false}
                        type="monotone"
                        dataKey="revenue"
                        stroke="#e9a35e"
                        strokeWidth={2}
                        fill="url(#dailyRevenue)"
                      />
                      <Area
                        isAnimationActive={false}
                        type="monotone"
                        dataKey="expenses"
                        stroke="#97be73"
                        strokeWidth={2}
                        fill="transparent"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Surface>
            )}
            {hasMonthly && (
              <Surface className="p-4">
                <SectionTitle
                  kicker={t("sections.trendKicker")}
                  title={t("sections.trendTitle")}
                  icon={TrendingUp}
                />
                <div className="mt-3 h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={localizedTrend}>
                      <CartesianGrid
                        stroke="rgba(241,220,196,0.08)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="localizedLabel"
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: "#b89078", fontSize: 11 }}
                      />
                      <YAxis hide />
                      <Tooltip
                        cursor={{ fill: "rgba(255,247,233,0.05)" }}
                        content={({ active, payload, label }) =>
                          active && payload?.length ? (
                            <ChartTooltip
                              label={label}
                              rows={[
                                {
                                  label: t("tooltips.revenue"),
                                  value: fmt(
                                    Number(payload[0]?.value ?? 0),
                                    currency,
                                    locale,
                                  ),
                                  color: "#e9a35e",
                                },
                                {
                                  label: t("tooltips.expenses"),
                                  value: fmt(
                                    Number(payload[1]?.value ?? 0),
                                    currency,
                                    locale,
                                  ),
                                  color: "#97be73",
                                },
                              ]}
                            />
                          ) : null
                        }
                      />
                      <Bar
                        isAnimationActive={false}
                        dataKey="revenue"
                        fill="#e9a35e"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        isAnimationActive={false}
                        dataKey="expenses"
                        fill="#97be73"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Surface>
            )}
          </div>
        ) : (
          <p className={styles.quiet}>{w("emptyTrend")}</p>
        ))}
      {count > 0 && (
        <div className="grid gap-4 xl:grid-cols-2">
          {data.top_items_30d.length > 0 && (
            <DataTable
              kicker={t("sections.progressTitle")}
              title={t("sections.topItemsTitle")}
              emptyIcon={UtensilsCrossed}
              emptyTitle={t("empty.noSalesTitle")}
              emptyBody={t("empty.noSalesBody")}
              hasRows={data.top_items_30d.length > 0}
              headers={[
                t("tables.item"),
                t("tables.sold"),
                t("tables.revenue"),
              ]}
            >
              {data.top_items_30d.slice(0, 6).map((item) => (
                <tr key={item.name}>
                  <td className="py-3 pr-3 font-medium text-[#fff7e9]">
                    {item.name}
                  </td>
                  <td className="py-3 pr-3 text-right tabular-nums text-[#c9b7a0]">
                    {item.quantity}
                  </td>
                  <td className="py-3 text-right tabular-nums text-[#fff7e9]">
                    {fmt(item.revenue, currency, locale)}
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
          {data.payroll_current_month && (
            <Surface className="p-4">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#e9a35e]">
                    {t("sections.payrollKicker")}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-[#fff7e9]">
                    {t("sections.payrollTitle")}
                  </h2>
                </div>
                {data.access.people && (
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="h-11 shrink-0 rounded-md text-[#f1dcc4] hover:bg-[#fff7e9]/10 hover:text-[#fff7e9]"
                  >
                    <Link href={`/${appLocale}/control/people`}>
                      {t("payroll.openSalary")}
                    </Link>
                  </Button>
                )}
              </div>

              {data.payroll_current_month.approved_hours > 0 ? (
                <div className="space-y-4">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="rounded-lg bg-[#080705]/22 p-3">
                      <p className="text-xs text-[#b89078]">
                        {t("payroll.approved")}
                      </p>
                      <p className="mt-1 text-xl font-semibold tabular-nums text-[#fff7e9]">
                        {fmt(
                          data.payroll_current_month.approved_amount,
                          currency,
                          locale,
                        )}
                      </p>
                      <p className="mt-1 text-xs text-[#c9b7a0]">
                        {t("payroll.approvedHours", {
                          hours:
                            data.payroll_current_month.approved_hours.toFixed(
                              1,
                            ),
                        })}
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#080705]/22 p-3">
                      <p className="text-xs text-[#b89078]">
                        {t("payroll.projected")}
                      </p>
                      <p className="mt-1 text-xl font-semibold tabular-nums text-[#fff7e9]">
                        {fmt(
                          data.payroll_current_month.projected_month_amount,
                          currency,
                          locale,
                        )}
                      </p>
                      <p className="mt-1 text-xs text-[#c9b7a0]">
                        {t("payroll.dailyAverage", {
                          amount: fmt(
                            data.payroll_current_month.average_daily_amount,
                            currency,
                            locale,
                          ),
                        })}
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#080705]/22 p-3">
                      <p className="text-xs text-[#b89078]">
                        {t("payroll.remaining")}
                      </p>
                      <p className="mt-1 text-xl font-semibold tabular-nums text-[#fff7e9]">
                        {fmt(
                          data.payroll_current_month
                            .remaining_projection_amount,
                          currency,
                          locale,
                        )}
                      </p>
                      <p className="mt-1 text-xs text-[#c9b7a0]">
                        {t("payroll.peopleCount", {
                          count:
                            data.payroll_current_month.employees_with_hours,
                        })}
                      </p>
                    </div>
                  </div>

                  {data.payroll_current_month.missing_rate_count > 0 ? (
                    <p className="text-xs text-amber-200">
                      {t("payroll.missingRates", {
                        count: data.payroll_current_month.missing_rate_count,
                      })}
                    </p>
                  ) : null}

                  <div className="overflow-x-auto">
                    <table className="w-full table-fixed text-sm">
                      <thead>
                        <tr className="border-b border-[#f1dcc4]/10 text-xs font-medium text-[#b89078]">
                          <th className="py-2 pr-3 text-left">
                            {t("tables.branch")}
                          </th>
                          <th className="py-2 pr-3 text-right">
                            {t("tables.hours")}
                          </th>
                          <th className="py-2 pr-3 text-right">
                            {t("tables.approvedPay")}
                          </th>
                          <th className="py-2 text-right">
                            {t("tables.projectedPay")}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f1dcc4]/10">
                        {data.payroll_current_month.branch_payroll
                          .slice(0, 4)
                          .map((branch) => (
                            <tr key={branch.restaurant_id}>
                              <td className="py-3 pr-3 font-medium text-[#fff7e9]">
                                {branch.name}
                              </td>
                              <td className="py-3 pr-3 text-right tabular-nums text-[#c9b7a0]">
                                {t("hoursValue", {
                                  hours: branch.approved_hours.toFixed(1),
                                })}
                              </td>
                              <td className="py-3 pr-3 text-right tabular-nums text-[#fff7e9]">
                                {fmt(branch.approved_amount, currency, locale)}
                              </td>
                              <td className="py-3 text-right tabular-nums text-[#fff7e9]">
                                {fmt(
                                  branch.projected_month_amount,
                                  currency,
                                  locale,
                                )}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon={Users}
                  title={t("payroll.emptyTitle")}
                  body={t("payroll.emptyBody")}
                />
              )}
            </Surface>
          )}
        </div>
      )}
    </div>
  );
}
function SectionTitle({
  kicker,
  title,
  icon: Icon,
}: {
  kicker: string;
  title: string;
  icon: ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#e9a35e]">
          {kicker}
        </p>
        <h2 className="mt-1 text-lg font-semibold text-[#fff7e9]">{title}</h2>
      </div>
      <Icon className="h-5 w-5 text-[#c9b7a0]" />
    </div>
  );
}

function DataTable({
  kicker,
  title,
  headers,
  hasRows,
  emptyIcon,
  emptyTitle,
  emptyBody,
  children,
  action,
  tableClassName,
}: {
  kicker: string;
  title: string;
  headers: string[];
  hasRows: boolean;
  emptyIcon: ComponentType<{ className?: string }>;
  emptyTitle: string;
  emptyBody: string;
  children: ReactNode;
  action?: ReactNode;
  tableClassName?: string;
}) {
  return (
    <Surface className="p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#e9a35e]">
            {kicker}
          </p>
          <h2 className="mt-1 text-lg font-semibold text-[#fff7e9]">{title}</h2>
        </div>
        {action}
      </div>
      {hasRows ? (
        <div className="overflow-x-auto">
          <table className={cn("w-full table-fixed text-sm", tableClassName)}>
            <thead>
              <tr className="border-b border-[#f1dcc4]/10 text-xs font-medium text-[#b89078]">
                {headers.map((header, index) => (
                  <th
                    key={header}
                    className={cn(
                      "py-2 pr-3 text-left",
                      index > 0 && "text-right",
                    )}
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1dcc4]/10">{children}</tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={emptyIcon} title={emptyTitle} body={emptyBody} />
      )}
    </Surface>
  );
}

function EmptyState({
  icon: Icon,
  title,
  body,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  body: string;
}) {
  return (
    <div className="flex py-3 items-center gap-3 rounded-lg bg-[#080705]/22 px-4">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#fff7e9]/8 text-[#c9b7a0]">
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <p className="text-sm font-semibold text-[#fff7e9]">{title}</p>
        <p className="mt-1 text-xs leading-5 text-[#b89078]">{body}</p>
      </div>
    </div>
  );
}
