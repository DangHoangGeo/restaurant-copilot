import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import EmployeeQRPanel from "@/components/features/admin/employees/EmployeeQRPanel";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { buildAuthorizationService } from "@/lib/server/authorization/service";
import { resolveFounderControlContext } from "@/lib/server/control/access";
import { getBranchTeamPayrollData } from "@/lib/server/control/branch-team";
import { listEmployeeSalaryPaymentHistory } from "@/lib/server/control/salary-payments";
import { getLocalDateString } from "@/lib/server/dashboard/dates";
import {
  getEmployeeBankAccountNumber,
  listOrganizationBranches,
  listOrganizationEmployees,
} from "@/lib/server/organizations/queries";
import { cn } from "@/lib/utils";

const GLASS_PANEL =
  "border border-[rgba(241,220,196,0.14)] bg-[#1A130D]/72 text-[#FFF8EE] shadow-xl shadow-[#080705]/25 backdrop-blur-xl";
const GLASS_SUB_PANEL =
  "border border-[rgba(241,220,196,0.12)] bg-[#FFF7E9]/8 text-[#FFF8EE] backdrop-blur-md";
const GLASS_TABLE_HEAD = "bg-[#2E2117]/92 text-[#E9C7A4]";
const DARK_TEXT = "text-[#FFF8EE]";
const MUTED_TEXT = "text-[#C9B7A0]";

type JobTitle = "manager" | "chef" | "server" | "cashier" | "part_time";

function formatMoney(amount: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "JPY" ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function formatDate(value: string | null | undefined, locale: string): string {
  if (!value) return "-";
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function monthLabel(value: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      month: "long",
      year: "numeric",
    }).format(new Date(`${value}-01T00:00:00`));
  } catch {
    return value;
  }
}

function formatTime(value: string | null | undefined, locale: string): string {
  if (!value) return "-";
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function displayValue(value: string | null | undefined): string {
  return value?.trim() ? value : "-";
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; employeeId: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "owner.employees.people" });
  return { title: t("detailPage.title") };
}

export default async function ControlEmployeeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; employeeId: string }>;
  searchParams?: Promise<{ branch?: string; month?: string }>;
}) {
  const { locale, employeeId } = await params;
  const query = await searchParams;
  const ctx = await resolveFounderControlContext();

  if (!ctx) notFound();

  const authz = buildAuthorizationService(ctx);
  const canViewEmployees = authz?.can("employees") ?? false;
  const canManage = authz?.canManageMembers() ?? false;
  const canViewPeople = canManage || canViewEmployees;

  if (!canViewPeople) {
    redirect(`/${locale}/control/overview`);
  }

  const t = await getTranslations({ locale, namespace: "owner.employees.people" });
  const tRoles = await getTranslations({ locale, namespace: "owner.employees.roles" });
  const branches = await listOrganizationBranches(ctx.organization.id);
  const accessibleBranches = branches.filter((branch) =>
    ctx.accessibleRestaurantIds.includes(branch.id),
  );
  const employees = canViewEmployees
    ? await listOrganizationEmployees(ctx.accessibleRestaurantIds)
    : [];
  const employee = employees.find((row) => row.employee_id === employeeId);

  if (!employee) notFound();

  const selectedMonth =
    query?.month && /^\d{4}-\d{2}$/.test(query.month)
      ? query.month
      : getLocalDateString(ctx.organization.timezone).slice(0, 7);
  const branch = accessibleBranches.find(
    (item) => item.id === employee.restaurant_id,
  );
  const branchEmployees = employees.filter(
    (row) => row.restaurant_id === employee.restaurant_id,
  );
  const payroll = branch
    ? await getBranchTeamPayrollData({
        branchId: branch.id,
        employees: branchEmployees,
        timezone: ctx.organization.timezone,
        currency: ctx.organization.currency,
        monthKey: selectedMonth,
      })
    : null;
  const employeePayroll =
    payroll?.employees.find((row) => row.employeeId === employee.employee_id) ??
    null;
  const paymentHistory = await listEmployeeSalaryPaymentHistory(employee.employee_id);
  const bankAccountNumber = await getEmployeeBankAccountNumber(employee.employee_id);
  const currentRate =
    payroll?.rolePayRates.find((rate) => rate.jobTitle === employee.job_title)
      ?.hourlyRate ?? null;
  const backHref = `/${locale}/control/people?branch=${employee.restaurant_id}&month=${selectedMonth}`;

  return (
    <div className="space-y-5">
      <header className="rounded-[10px] bg-[#2E2117] p-5 text-[#FFF8EE] shadow-xl shadow-[#8A4E24]/15">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
              {t("detailPage.eyebrow")}
            </p>
            <h1 className="mt-2 text-2xl font-semibold leading-tight">
              {employee.name}
            </h1>
            <p className={cn("mt-2 text-sm", MUTED_TEXT)}>
              {employee.restaurant_name} · {tRoles(employee.job_title as JobTitle)}
            </p>
          </div>
          <Link
            href={backHref}
            className="inline-flex min-h-10 items-center justify-center rounded-[8px] border border-[rgba(241,220,196,0.18)] bg-[#FFF7E9]/8 px-3 text-sm font-medium text-[#F6E8D3] hover:bg-[#FFF7E9]/14 hover:text-white"
          >
            {t("detailPage.back")}
          </Link>
        </div>
      </header>

      <section className="grid gap-3 md:grid-cols-4">
        {[
          [t("detailPage.status"), employee.is_active ? t("common.active") : t("common.inactive")],
          [t("detailPage.joined"), formatDate(employee.created_at, locale)],
          [t("detail.fields.rate"), currentRate == null ? t("common.missing") : formatMoney(currentRate, ctx.organization.currency, locale)],
          [t("detail.fields.salary"), employeePayroll?.estimatedPayroll == null ? t("common.rateNeeded") : formatMoney(employeePayroll.estimatedPayroll, ctx.organization.currency, locale)],
        ].map(([label, value]) => (
          <div key={label} className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
            <p className={cn("text-xs", MUTED_TEXT)}>{label}</p>
            <p className={cn("mt-2 text-lg font-semibold tabular-nums", DARK_TEXT)}>
              {value}
            </p>
          </div>
        ))}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)]">
        <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
            {t("detailPage.profile")}
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {[
              [t("detail.fields.email"), employee.email],
              [t("detail.fields.gender"), employee.private_profile?.gender],
              [t("detail.fields.phone"), employee.private_profile?.phone],
              [t("detail.fields.contact_email"), employee.private_profile?.contact_email],
              [t("detail.fields.address"), employee.private_profile?.address],
              [t("detail.fields.facebook_url"), employee.private_profile?.facebook_url],
              [t("detail.fields.tax_social_number"), employee.private_profile?.tax_social_number],
              [t("detail.fields.insurance_number"), employee.private_profile?.insurance_number],
            ].map(([label, value]) => (
              <div key={label} className={cn("rounded-[8px] px-3 py-2", GLASS_SUB_PANEL)}>
                <p className={cn("text-[11px]", MUTED_TEXT)}>{label}</p>
                <p className={cn("mt-1 text-sm font-medium", DARK_TEXT)}>
                  {displayValue(value)}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
            {t("detailPage.paymentInfo")}
          </p>
          <div className="mt-4 grid gap-2">
            {[
              [t("detail.fields.bank_name"), employee.private_profile?.bank_name],
              [t("detail.fields.bank_branch_name"), employee.private_profile?.bank_branch_name],
              [t("detail.fields.bank_account_type"), employee.private_profile?.bank_account_type],
              [t("detail.fields.bank_account_number"), bankAccountNumber],
              [t("detail.fields.bank_account_holder"), employee.private_profile?.bank_account_holder],
            ].map(([label, value]) => (
              <div key={label} className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 border-b border-[rgba(241,220,196,0.1)] py-2 text-sm">
                <span className={MUTED_TEXT}>{label}</span>
                <span className={cn("min-w-0 break-words text-right font-medium", DARK_TEXT)}>
                  {displayValue(value)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className={cn("overflow-hidden rounded-[10px]", GLASS_PANEL)}>
          <div className="border-b border-[rgba(241,220,196,0.12)] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
              {t("detailPage.workingHistory")}
            </p>
            <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
              {monthLabel(selectedMonth, locale)}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {[t("payment.table.date"), t("payment.table.checkIn"), t("payment.table.checkOut"), t("payment.table.hours"), t("payment.table.status"), t("payment.table.notes")].map((label) => (
                    <TableHead key={label} className={GLASS_TABLE_HEAD}>
                      {label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {employeePayroll?.dailyHours.length ? (
                  employeePayroll.dailyHours.map((row) => (
                    <TableRow key={row.workDate} className="border-[rgba(241,220,196,0.08)] hover:bg-[#FFF7E9]/6">
                      <TableCell>{formatDate(`${row.workDate}T00:00:00`, locale)}</TableCell>
                      <TableCell>{formatTime(row.firstCheckIn, locale)}</TableCell>
                      <TableCell>{formatTime(row.lastCheckOut, locale)}</TableCell>
                      <TableCell>{row.totalHours == null ? "-" : `${row.totalHours.toFixed(1)}h`}</TableCell>
                      <TableCell>
                        <Badge className="rounded-[6px] bg-[#FFF7E9]/12 text-[#F4D0A2] hover:bg-[#FFF7E9]/12">
                          {t(`payment.status.${row.status}`)}
                        </Badge>
                      </TableCell>
                      <TableCell>{row.approvalNotes || row.exceptionNotes || "-"}</TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className={cn("py-10 text-center text-sm", MUTED_TEXT)}>
                      {t("payment.noRecords")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </section>

        <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
            {t("detailPage.roleHistory")}
          </p>
          <div className="mt-4 rounded-[8px] border border-[rgba(241,220,196,0.12)] bg-[#080705]/22 p-3">
            <p className={cn("text-sm font-semibold", DARK_TEXT)}>
              {tRoles(employee.job_title as JobTitle)}
            </p>
            <p className={cn("mt-1 text-xs", MUTED_TEXT)}>
              {t("detailPage.roleSince", {
                date: formatDate(employee.created_at, locale),
              })}
            </p>
          </div>
          <p className={cn("mt-3 text-xs", MUTED_TEXT)}>
            {t("detailPage.roleHistoryNote")}
          </p>
        </section>
      </div>

      <section className={cn("overflow-hidden rounded-[10px]", GLASS_PANEL)}>
        <div className="border-b border-[rgba(241,220,196,0.12)] p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
            {t("detailPage.paymentHistory")}
          </p>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {[t("payroll.month"), t("payment.approvedHours"), t("payment.baseSalary"), t("payment.bonus"), t("payment.taxAmount"), t("payment.total"), t("payroll.paid")].map((label) => (
                  <TableHead key={label} className={GLASS_TABLE_HEAD}>
                    {label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {paymentHistory.length > 0 ? (
                paymentHistory.map((payment) => (
                  <TableRow key={payment.id} className="border-[rgba(241,220,196,0.08)] hover:bg-[#FFF7E9]/6">
                    <TableCell>{monthLabel(payment.month_key, locale)}</TableCell>
                    <TableCell>{payment.approved_hours.toFixed(1)}h</TableCell>
                    <TableCell>{formatMoney(payment.base_salary, payment.currency, locale)}</TableCell>
                    <TableCell>{formatMoney(payment.bonus_amount, payment.currency, locale)}</TableCell>
                    <TableCell>{t("payment.taxNotRecorded")}</TableCell>
                    <TableCell className="font-semibold">{formatMoney(payment.salary_total, payment.currency, locale)}</TableCell>
                    <TableCell>{formatDate(payment.paid_at, locale)}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className={cn("py-10 text-center text-sm", MUTED_TEXT)}>
                    {t("detailPage.noPayments")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
          <EmployeeQRPanel
            employeeId={employee.employee_id}
            employeeName={employee.name}
            restaurantId={employee.restaurant_id}
          />
        </section>

        <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
            {t("detailPage.portal")}
          </p>
          <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
            {employee.email}
          </h2>
          <p className={cn("mt-2 text-sm", MUTED_TEXT)}>
            {t("detailPage.portalBody")}
          </p>
        </section>
      </div>
    </div>
  );
}
