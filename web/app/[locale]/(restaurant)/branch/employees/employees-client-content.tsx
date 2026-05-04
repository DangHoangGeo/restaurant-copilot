"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarPlus,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  Loader2,
  Pencil,
  QrCode,
  Trash2,
  UserPlus,
  Users,
  WalletCards,
} from "lucide-react";
import { toast } from "sonner";
import QRScannerModal from "./components/QRScannerModal";
import EmployeeQRPanel from "@/components/features/admin/employees/EmployeeQRPanel";
import { DailyAttendanceApprovalPanel } from "@/components/features/admin/employees/DailyAttendanceApprovalPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  BranchTeamEmployeeSummary,
  BranchTeamPayrollData,
} from "@/lib/server/control/branch-team";
import { buildBranchPath } from "@/lib/branch-paths";
import { cn } from "@/lib/utils";
import type { OrgEmployee } from "@/shared/types/organization";

export type BranchEmployeesView =
  | "today"
  | "scanner"
  | "schedule"
  | "hours"
  | "performance"
  | "staff";

type JobTitle = "manager" | "chef" | "server" | "cashier" | "part_time";
type AttendanceStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "correction_pending";
type ScanFeedback = { ok: boolean; message: string };
type ScheduleDisplayMode = "week" | "month";

interface DailySummary {
  id: string;
  employee_id: string;
  employee_name: string | null;
  employee_email: string | null;
  work_date: string;
  first_check_in: string | null;
  last_check_out: string | null;
  total_hours: number | null;
  status: AttendanceStatus;
  has_exception: boolean;
  exception_notes: string | null;
}

interface ScheduleFormState {
  mode: "add" | "edit";
  scheduleId: string | null;
  employeeId: string;
  startTime: string;
  endTime: string;
}

interface EmployeesClientContentProps {
  branchId: string;
  branchName: string;
  branchSubdomain: string | null;
  employees: OrgEmployee[];
  payroll: BranchTeamPayrollData;
  currency: string;
  monthKey: string;
  dailyDate: string;
  ownerPeopleHref: string;
  view: BranchEmployeesView;
  canManageEmployees: boolean;
  canManageAttendance: boolean;
}

const GLASS_PANEL =
  "border border-[#6B4B32]/12 bg-[#F8EDDA] text-[#2E2117] shadow-sm";
const GLASS_SUB_PANEL =
  "border border-[#6B4B32]/12 bg-[#FFF8EC] text-[#2E2117]";
const GLASS_INPUT =
  "border-[#B98A5B]/24 bg-[#FFF8EC] text-[#2E2117] placeholder:text-[#7D6A58]/65 focus-visible:ring-[#C8773E]/35";
const GLASS_TABLE_HEAD = "bg-[#EAD7BE] text-[#6B4B32]";
const GLASS_BUTTON =
  "border-[#B98A5B]/30 bg-[#FFF8EC] text-[#6B4B32] hover:bg-[#F1DDC0]";
const DARK_TEXT = "text-[#2E2117]";
const MUTED_TEXT = "text-[#7D6A58]";

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const DEMAND_HOURS = [
  9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
] as const;
const JOB_TITLES: JobTitle[] = [
  "manager",
  "chef",
  "server",
  "cashier",
  "part_time",
];
const STAFF_WORKSPACE_VIEWS = [
  ["today", "views.today"],
  ["schedule", "views.schedule"],
  ["hours", "views.hours"],
  ["performance", "views.performance"],
  ["staff", "views.staff"],
] as Array<[Exclude<BranchEmployeesView, "scanner">, string]>;

function formatHours(hours: number | null | undefined): string {
  return hours == null ? "-" : `${Number(hours).toFixed(1)}h`;
}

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

function formatTime(value: string | null | undefined, locale: string): string {
  if (!value) return "-";
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return value.slice(11, 16);
  }
}

function formatDate(value: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
    }).format(new Date(`${value}T00:00:00`));
  } catch {
    return value;
  }
}

function isoWeekday(dateString: string): number {
  const [year, month, day] = dateString.split("-").map(Number);
  const jsDay = new Date(year, month - 1, day).getDay();
  return jsDay === 0 ? 7 : jsDay;
}

function buildCalendarDays(monthKey: string): Array<{
  date: string;
  day: number;
  weekday: number;
  isToday: boolean;
}> {
  const [year, month] = monthKey.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  const today = new Date().toISOString().slice(0, 10);
  return Array.from({ length: lastDay }, (_, index) => {
    const day = index + 1;
    const date = `${monthKey}-${String(day).padStart(2, "0")}`;
    return {
      date,
      day,
      weekday: isoWeekday(date),
      isToday: date === today,
    };
  });
}

function addDays(dateString: string, days: number): string {
  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function startOfIsoWeek(dateString: string): string {
  return addDays(dateString, 1 - isoWeekday(dateString));
}

function buildWeekDays(weekStart: string): Array<{
  date: string;
  day: number;
  weekday: number;
  isToday: boolean;
}> {
  const today = new Date().toISOString().slice(0, 10);
  return WEEKDAYS.map((weekday, index) => {
    const date = addDays(weekStart, index);
    return {
      date,
      day: Number(date.slice(8, 10)),
      weekday,
      isToday: date === today,
    };
  });
}

function initialWeekStartForMonth(
  monthKey: string,
  preferredDate: string,
): string {
  return startOfIsoWeek(
    preferredDate.startsWith(monthKey) ? preferredDate : `${monthKey}-01`,
  );
}

function normalizeTimeForInput(value: string | null | undefined): string {
  return value ? value.slice(0, 5) : "";
}

function roleCountsForShifts(
  shifts: Array<{
    employee: OrgEmployee & { payroll: BranchTeamEmployeeSummary | null };
  }>,
): Record<JobTitle, number> {
  return shifts.reduce<Record<JobTitle, number>>(
    (counts, shift) => {
      const role = shift.employee.job_title as JobTitle;
      counts[role] = (counts[role] ?? 0) + 1;
      return counts;
    },
    {
      manager: 0,
      chef: 0,
      server: 0,
      cashier: 0,
      part_time: 0,
    },
  );
}

function demandHour(
  demand: BranchTeamPayrollData["demand"] | null | undefined,
  weekday: number,
  hour: number,
) {
  const orderCount =
    demand?.hours
      .filter((entry) => entry.weekday === weekday && entry.hour === hour)
      .reduce((sum, entry) => sum + entry.orderCount, 0) ?? 0;
  const maxCount = Math.max(
    0,
    ...WEEKDAYS.flatMap((day) =>
      DEMAND_HOURS.map(
        (demandHour) =>
          demand?.hours
            .filter(
              (entry) => entry.weekday === day && entry.hour === demandHour,
            )
            .reduce((sum, entry) => sum + entry.orderCount, 0) ?? 0,
      ),
    ),
  );
  return {
    orderCount,
    intensity: maxCount > 0 ? orderCount / maxCount : 0,
  };
}

function shiftLabel(
  slot: BranchTeamEmployeeSummary["weeklySchedule"][number],
): string {
  return `${slot.startTime.slice(0, 5)}-${slot.endTime.slice(0, 5)}`;
}

export default function EmployeesClientContent({
  branchId,
  branchName,
  branchSubdomain,
  employees,
  payroll,
  currency,
  monthKey,
  dailyDate,
  ownerPeopleHref,
  view,
  canManageEmployees,
  canManageAttendance,
}: EmployeesClientContentProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("owner.employees.branchWorkspace");
  const tDashboard = useTranslations("owner.employees.dashboard");
  const tQr = useTranslations("owner.employees.qrScannerModal");
  const tRoles = useTranslations("owner.employees.roles");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(
    null,
  );
  const [addOpen, setAddOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [dailySummaries, setDailySummaries] = useState<DailySummary[]>([]);
  const [dailyLoading, setDailyLoading] = useState(false);
  const [addForm, setAddForm] = useState({
    name: "",
    email: "",
    job_title: "server" as JobTitle,
  });

  const payrollCurrency =
    payroll.rolePayRates.find((rate) => rate.currency)?.currency ?? currency;
  const payrollByEmployeeId = useMemo(
    () =>
      new Map(
        payroll.employees.map((employee) => [employee.employeeId, employee]),
      ),
    [payroll.employees],
  );
  const visibleEmployees = useMemo(() => {
    return employees.map((employee) => ({
      ...employee,
      payroll: payrollByEmployeeId.get(employee.employee_id) ?? null,
    }));
  }, [employees, payrollByEmployeeId]);
  const selectedEmployee =
    visibleEmployees.find(
      (employee) => employee.employee_id === selectedEmployeeId,
    ) ?? null;
  const selectedRate =
    selectedEmployee?.payroll != null
      ? (payroll.rolePayRates.find(
          (rate) => rate.jobTitle === selectedEmployee.payroll?.jobTitle,
        )?.hourlyRate ?? null)
      : null;
  const dailySummaryByEmployeeId = useMemo(
    () =>
      new Map(dailySummaries.map((summary) => [summary.employee_id, summary])),
    [dailySummaries],
  );
  const todayWeekday = isoWeekday(dailyDate);
  const todaysSchedule = visibleEmployees
    .flatMap((employee) => {
      const slots =
        employee.payroll?.weeklySchedule.filter(
          (slot) => slot.weekday === todayWeekday,
        ) ?? [];
      return slots.map((slot) => ({ employee, slot }));
    })
    .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime));
  const selectedDailySummary = selectedEmployee
    ? dailySummaryByEmployeeId.get(selectedEmployee.employee_id)
    : undefined;
  const selectedTodayShifts = selectedEmployee
    ? todaysSchedule.filter(
        ({ employee }) => employee.employee_id === selectedEmployee.employee_id,
      )
    : [];
  const pendingToday = dailySummaries.filter(
    (summary) =>
      summary.status === "pending" || summary.status === "correction_pending",
  ).length;
  const checkedInToday = dailySummaries.filter(
    (summary) => summary.first_check_in != null,
  ).length;
  const checkedOutToday = dailySummaries.filter(
    (summary) => summary.last_check_out != null,
  ).length;
  const missingRatesText = payroll.totals.missingRateRoles
    .map((role) => tRoles(role as JobTitle))
    .join(", ");

  const viewHref = (
    targetView: BranchEmployeesView,
    targetBranchId = branchId,
  ) =>
    buildBranchPath(
      locale,
      targetBranchId,
      targetView === "today" ? "employees" : `employees/${targetView}`,
    );

  const selectMonth = (value: string) => {
    if (!/^\d{4}-\d{2}$/.test(value)) return;
    router.push(`${viewHref(view)}?month=${value}`, { scroll: false });
  };

  const loadDailySummaries = useCallback(async () => {
    if (!canManageAttendance) return;
    setDailyLoading(true);
    try {
      const params = new URLSearchParams({
        restaurant_id: branchId,
        date_from: dailyDate,
        date_to: dailyDate,
      });
      const response = await fetch(
        `/api/v1/owner/attendance/summaries?${params.toString()}`,
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? t("today.loadError"));
      }
      setDailySummaries(body.summaries ?? []);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("today.loadError"),
      );
    } finally {
      setDailyLoading(false);
    }
  }, [branchId, canManageAttendance, dailyDate, t]);

  useEffect(() => {
    void loadDailySummaries();
  }, [loadDailySummaries]);

  const handleScanSuccess = async (qrData: string): Promise<ScanFeedback> => {
    try {
      const response = await fetch("/api/v1/attendance/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          credential_token: qrData,
          restaurant_id: branchId,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const apiMessage = String(
          result.error || result.message || tQr("notifications.scanApiError"),
        );
        const normalizedMessage = apiMessage.toLowerCase();
        if (
          response.status === 409 &&
          normalizedMessage.includes("already checked out")
        ) {
          throw new Error(tQr("notifications.alreadyCheckedOut"));
        }
        if (
          response.status === 409 &&
          normalizedMessage.includes("already checked in")
        ) {
          throw new Error(tQr("notifications.alreadyCheckedIn"));
        }
        if (
          response.status === 409 &&
          normalizedMessage.includes("not checked in")
        ) {
          throw new Error(tQr("notifications.notCheckedIn"));
        }
        throw new Error(apiMessage);
      }
      const message =
        result.event_type === "check_out"
          ? t("toasts.checkedOut")
          : t("toasts.checkedIn");
      toast.success(message);
      if (result.summary?.has_exception) {
        toast.warning(tDashboard("scanExceptionWarning"));
      }
      await loadDailySummaries();
      router.refresh();
      return { ok: true, message };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(message);
      return { ok: false, message };
    }
  };

  const handleAddEmployee = async () => {
    if (!addForm.name.trim() || !addForm.email.trim()) {
      toast.error(t("toasts.addMissingFields"));
      return;
    }
    setAdding(true);
    try {
      const response = await fetch("/api/v1/owner/organization/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurant_id: branchId,
          name: addForm.name.trim(),
          email: addForm.email.trim(),
          job_title: addForm.job_title,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? t("toasts.addError"));
      }
      toast.success(body.message ?? t("toasts.addSuccess"));
      setAddOpen(false);
      setAddForm({ name: "", email: "", job_title: "server" });
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("toasts.addError"),
      );
    } finally {
      setAdding(false);
    }
  };

  if (view === "scanner") {
    return (
      <ScannerView
        branchName={branchName}
        branchSubdomain={branchSubdomain}
        dailyDate={dailyDate}
        returnHref={viewHref("today")}
        onScanSuccess={handleScanSuccess}
      />
    );
  }

  return (
    <div className="space-y-5">
      <header className={cn("rounded-[10px] p-5", GLASS_PANEL)}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8A5A34]">
              {t("eyebrow")}
            </p>
            <h1 className="mt-2 text-2xl font-semibold leading-tight">
              {branchName}
            </h1>
            <p className={cn("mt-1 text-sm", MUTED_TEXT)}>
              {branchSubdomain ? branchSubdomain : t("subdomainFallback")} ·{" "}
              {view === "today" ? dailyDate : payroll.monthLabel}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManageEmployees && view === "staff" ? (
              <Button
                type="button"
                className="h-10 rounded-[8px] bg-[#AB6E3C] text-white hover:bg-[#8A4E24]"
                onClick={() => setAddOpen(true)}
              >
                <UserPlus className="h-4 w-4" />
                {t("actions.add")}
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <section className={cn("rounded-[10px] p-2", GLASS_PANEL)}>
        <div className="grid gap-2">
          <nav
            className="grid gap-1 sm:grid-cols-3 lg:grid-cols-5"
            aria-label={t("views.label")}
          >
            {STAFF_WORKSPACE_VIEWS.filter(([targetView]) => {
              if (targetView === "hours") {
                return canManageAttendance;
              }
              if (
                targetView === "schedule" ||
                targetView === "performance" ||
                targetView === "staff"
              ) {
                return canManageEmployees;
              }
              return true;
            }).map(([targetView, labelKey]) => (
              <Link
                key={targetView}
                href={viewHref(targetView)}
                className={cn(
                  "flex min-h-10 items-center justify-center rounded-[8px] px-3 text-sm font-medium transition-colors",
                  view === targetView
                    ? "bg-[#AB6E3C] text-white shadow-sm"
                    : "text-[#6B4B32] hover:bg-[#F1DDC0]",
                )}
                aria-current={view === targetView ? "page" : undefined}
              >
                {t(labelKey)}
              </Link>
            ))}
          </nav>
        </div>
      </section>

      {view === "today" ? (
        <TodayView
          dailyDate={dailyDate}
          dailyLoading={dailyLoading}
          todaysSchedule={todaysSchedule}
          dailySummaryByEmployeeId={dailySummaryByEmployeeId}
          checkedInToday={checkedInToday}
          checkedOutToday={checkedOutToday}
          pendingToday={pendingToday}
          locale={locale}
          viewHref={viewHref}
          canManageAttendance={canManageAttendance}
          onRefresh={loadDailySummaries}
        />
      ) : null}

      {view === "schedule" ? (
        <ScheduleView
          branchId={branchId}
          monthKey={monthKey}
          dailyDate={dailyDate}
          payroll={payroll}
          visibleEmployees={visibleEmployees}
          dailySummaryByEmployeeId={dailySummaryByEmployeeId}
          locale={locale}
          canManageEmployees={canManageEmployees}
          canManageAttendance={canManageAttendance}
          selectMonth={selectMonth}
          onScheduleChanged={() => router.refresh()}
        />
      ) : null}

      {view === "hours" && canManageAttendance ? (
        <DailyAttendanceApprovalPanel
          restaurantId={branchId}
          initialDate={dailyDate}
          tone="light"
        />
      ) : null}

      {view === "performance" ? (
        <PerformanceView
          visibleEmployees={visibleEmployees}
          payroll={payroll}
          payrollCurrency={payrollCurrency}
          locale={locale}
          ownerPeopleHref={ownerPeopleHref}
          missingRatesText={missingRatesText}
        />
      ) : null}

      {view === "staff" ? (
        <StaffDirectoryView
          visibleEmployees={visibleEmployees}
          payrollCurrency={payrollCurrency}
          locale={locale}
          onViewEmployee={setSelectedEmployeeId}
        />
      ) : null}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className={cn("max-w-xl rounded-[10px]", GLASS_PANEL)}>
          <DialogHeader>
            <DialogTitle className={DARK_TEXT}>{t("add.title")}</DialogTitle>
            <DialogDescription className={MUTED_TEXT}>
              {t("add.description", { branch: branchName })}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className={MUTED_TEXT}>{t("add.name")}</Label>
              <Input
                className={GLASS_INPUT}
                value={addForm.name}
                onChange={(event) =>
                  setAddForm((current) => ({
                    ...current,
                    name: event.target.value,
                  }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label className={MUTED_TEXT}>{t("add.email")}</Label>
              <Input
                className={GLASS_INPUT}
                type="email"
                value={addForm.email}
                onChange={(event) =>
                  setAddForm((current) => ({
                    ...current,
                    email: event.target.value,
                  }))
                }
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className={MUTED_TEXT}>{t("add.role")}</Label>
              <Select
                value={addForm.job_title}
                onValueChange={(value) =>
                  setAddForm((current) => ({
                    ...current,
                    job_title: value as JobTitle,
                  }))
                }
              >
                <SelectTrigger className={GLASS_INPUT}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-[#B98A5B]/30 bg-[#FFF8EC] text-[#2E2117]">
                  {JOB_TITLES.map((jobTitle) => (
                    <SelectItem key={jobTitle} value={jobTitle}>
                      {tRoles(jobTitle)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className={GLASS_BUTTON}
              onClick={() => setAddOpen(false)}
            >
              {t("actions.cancel")}
            </Button>
            <Button
              type="button"
              className="bg-[#AB6E3C] text-white hover:bg-[#8A4E24]"
              onClick={handleAddEmployee}
              disabled={adding}
            >
              {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t("actions.sendInvite")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={view === "staff" && Boolean(selectedEmployee)}
        onOpenChange={(open) => {
          if (!open) setSelectedEmployeeId(null);
        }}
      >
        <DialogContent
          className={cn(
            "max-h-[90vh] max-w-3xl overflow-y-auto rounded-[10px]",
            GLASS_PANEL,
          )}
        >
          {selectedEmployee ? (
            <>
              <DialogHeader>
                <DialogTitle className={DARK_TEXT}>
                  {selectedEmployee.name}
                </DialogTitle>
                <DialogDescription className={MUTED_TEXT}>
                  {tRoles(selectedEmployee.job_title as JobTitle)} ·{" "}
                  {branchName}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  [t("detail.email"), selectedEmployee.email],
                  [
                    t("detail.rate"),
                    selectedRate != null
                      ? formatMoney(selectedRate, payrollCurrency, locale)
                      : t("table.missingRate"),
                  ],
                  [
                    t("detail.approved"),
                    formatHours(selectedEmployee.payroll?.approvedHours ?? 0),
                  ],
                  [
                    t("detail.pending"),
                    formatHours(selectedEmployee.payroll?.pendingHours ?? 0),
                  ],
                  [
                    t("detail.scheduled"),
                    formatHours(
                      selectedEmployee.payroll?.monthlyScheduledHours ?? 0,
                    ),
                  ],
                  [
                    t("detail.payroll"),
                    selectedEmployee.payroll?.estimatedPayroll != null
                      ? formatMoney(
                          selectedEmployee.payroll.estimatedPayroll,
                          payrollCurrency,
                          locale,
                        )
                      : t("table.needsRate"),
                  ],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className={cn("rounded-[8px] p-3", GLASS_SUB_PANEL)}
                  >
                    <p className={cn("text-xs", MUTED_TEXT)}>{label}</p>
                    <p className={cn("mt-1 text-sm font-semibold", DARK_TEXT)}>
                      {value}
                    </p>
                  </div>
                ))}
              </div>
              <section className={cn("rounded-[8px] p-3", GLASS_SUB_PANEL)}>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className={cn("text-xs", MUTED_TEXT)}>
                      {t("detail.todayLabel", { date: dailyDate })}
                    </p>
                    <h3 className={cn("mt-1 text-sm font-semibold", DARK_TEXT)}>
                      {t("detail.attendance")}
                    </h3>
                  </div>
                  <AttendanceBadge summary={selectedDailySummary} />
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-4">
                  {[
                    [
                      t("today.table.shift"),
                      selectedTodayShifts.length
                        ? selectedTodayShifts
                            .map(
                              ({ slot }) =>
                                `${slot.startTime.slice(0, 5)}-${slot.endTime.slice(0, 5)}`,
                            )
                            .join(", ")
                        : t("table.off"),
                    ],
                    [
                      t("today.table.checkIn"),
                      formatTime(selectedDailySummary?.first_check_in, locale),
                    ],
                    [
                      t("today.table.checkOut"),
                      formatTime(selectedDailySummary?.last_check_out, locale),
                    ],
                    [
                      t("detail.hours"),
                      formatHours(selectedDailySummary?.total_hours),
                    ],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="rounded-[8px] bg-[#F8EDDA] px-3 py-2"
                    >
                      <p className={cn("text-[11px]", MUTED_TEXT)}>{label}</p>
                      <p
                        className={cn(
                          "mt-1 text-sm font-semibold tabular-nums",
                          DARK_TEXT,
                        )}
                      >
                        {value}
                      </p>
                    </div>
                  ))}
                </div>
                {selectedDailySummary?.exception_notes ? (
                  <p className="mt-3 rounded-[8px] bg-amber-100 px-3 py-2 text-xs text-amber-900">
                    {selectedDailySummary.exception_notes}
                  </p>
                ) : null}
              </section>
              <section className={cn("rounded-[8px] p-3", GLASS_SUB_PANEL)}>
                <div className="flex items-center gap-2">
                  <Clock3 className="h-4 w-4 text-[#E9A35E]" />
                  <h3 className={cn("text-sm font-semibold", DARK_TEXT)}>
                    {t("detail.schedule")}
                  </h3>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {selectedEmployee.payroll?.weeklySchedule.length ? (
                    selectedEmployee.payroll.weeklySchedule.map(
                      (slot, index) => (
                        <div
                          key={`${slot.weekday}-${slot.startTime}-${index}`}
                          className={cn(
                            "rounded-[8px] px-3 py-2 text-sm",
                            GLASS_SUB_PANEL,
                            MUTED_TEXT,
                          )}
                        >
                          {t(`weekdays.${slot.weekday}`)} ·{" "}
                          {slot.startTime.slice(0, 5)}-
                          {slot.endTime.slice(0, 5)}
                        </div>
                      ),
                    )
                  ) : (
                    <p className={cn("text-sm", MUTED_TEXT)}>
                      {t("detail.noSchedule")}
                    </p>
                  )}
                </div>
              </section>
              {canManageAttendance ? (
                <section className={cn("rounded-[8px] p-3", GLASS_SUB_PANEL)}>
                  <EmployeeQRPanel
                    employeeId={selectedEmployee.employee_id}
                    employeeName={selectedEmployee.name}
                    restaurantId={branchId}
                  />
                </section>
              ) : null}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className={GLASS_BUTTON}
                  onClick={() => setSelectedEmployeeId(null)}
                >
                  {t("actions.close")}
                </Button>
                <Link
                  href={ownerPeopleHref}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-[8px] bg-[#AB6E3C] px-4 text-sm font-medium text-white hover:bg-[#8A4E24]"
                >
                  <WalletCards className="h-4 w-4" />
                  {t("actions.openOwnerPayroll")}
                </Link>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TodayView({
  dailyDate,
  dailyLoading,
  todaysSchedule,
  dailySummaryByEmployeeId,
  checkedInToday,
  checkedOutToday,
  pendingToday,
  locale,
  viewHref,
  canManageAttendance,
  onRefresh,
}: {
  dailyDate: string;
  dailyLoading: boolean;
  todaysSchedule: Array<{
    employee: OrgEmployee & { payroll: BranchTeamEmployeeSummary | null };
    slot: { startTime: string; endTime: string; hours: number };
  }>;
  dailySummaryByEmployeeId: Map<string, DailySummary>;
  checkedInToday: number;
  checkedOutToday: number;
  pendingToday: number;
  locale: string;
  viewHref: (targetView: BranchEmployeesView) => string;
  canManageAttendance: boolean;
  onRefresh: () => Promise<void>;
}) {
  const t = useTranslations("owner.employees.branchWorkspace");
  const tRoles = useTranslations("owner.employees.roles");

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section className={cn("overflow-hidden rounded-[10px]", GLASS_PANEL)}>
        <div className="flex flex-col gap-3 border-b border-[#6B4B32]/10 p-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p
              className={cn(
                "text-xs font-semibold uppercase tracking-[0.16em]",
                MUTED_TEXT,
              )}
            >
              {t("today.eyebrow")}
            </p>
            <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
              {t("today.title")}
            </h2>
            <p className={cn("mt-1 text-sm", MUTED_TEXT)}>
              {t("today.hint", {
                date: new Intl.DateTimeFormat(locale, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                }).format(new Date(`${dailyDate}T00:00:00`)),
              })}
            </p>
          </div>
          {canManageAttendance ? (
            <Button
              type="button"
              variant="outline"
              className={cn("h-10 rounded-[8px]", GLASS_BUTTON)}
              onClick={() => void onRefresh()}
              disabled={dailyLoading}
            >
              {dailyLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {t("today.refresh")}
            </Button>
          ) : null}
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {[
                  t("table.staff"),
                  t("today.table.shift"),
                  t("today.table.checkIn"),
                  t("today.table.checkOut"),
                  t("table.status"),
                ].map((column, index) => (
                  <TableHead
                    key={column}
                    className={cn(
                      index === 0 ? "min-w-[220px]" : "",
                      GLASS_TABLE_HEAD,
                    )}
                  >
                    {column}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {todaysSchedule.length > 0 ? (
                todaysSchedule.map(({ employee, slot }) => {
                  const summary = dailySummaryByEmployeeId.get(
                    employee.employee_id,
                  );
                  const roleLabel = tRoles(employee.job_title as JobTitle);
                  return (
                    <TableRow
                      key={`${employee.employee_id}-${slot.startTime}-${slot.endTime}`}
                      className="border-[#6B4B32]/10 hover:bg-[#F1DDC0]/45"
                    >
                      <EmployeeNameCell
                        name={employee.name}
                        detail={roleLabel}
                      />
                      <TableCell
                        className={cn("py-3 text-sm tabular-nums", DARK_TEXT)}
                      >
                        {slot.startTime.slice(0, 5)}-{slot.endTime.slice(0, 5)}
                        <span className={cn("ml-2 text-xs", MUTED_TEXT)}>
                          {formatHours(slot.hours)}
                        </span>
                      </TableCell>
                      <TableCell
                        className={cn("py-3 text-sm tabular-nums", MUTED_TEXT)}
                      >
                        {formatTime(summary?.first_check_in, locale)}
                      </TableCell>
                      <TableCell
                        className={cn("py-3 text-sm tabular-nums", MUTED_TEXT)}
                      >
                        {formatTime(summary?.last_check_out, locale)}
                      </TableCell>
                      <TableCell className="py-3">
                        <AttendanceBadge summary={summary} isToday />
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className={cn("py-12 text-center text-sm", MUTED_TEXT)}
                  >
                    {t("today.empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <aside className="space-y-3">
        <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
          <p
            className={cn(
              "text-xs font-semibold uppercase tracking-[0.16em]",
              MUTED_TEXT,
            )}
          >
            {t("today.statusTitle")}
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              [t("today.scheduled"), todaysSchedule.length],
              [t("today.checkedIn"), checkedInToday],
              [t("today.checkedOut"), checkedOutToday],
            ].map(([label, value]) => (
              <div
                key={label}
                className={cn("rounded-[8px] p-3", GLASS_SUB_PANEL)}
              >
                <p className={cn("text-xs", MUTED_TEXT)}>{label}</p>
                <p
                  className={cn(
                    "mt-1 text-xl font-semibold tabular-nums",
                    DARK_TEXT,
                  )}
                >
                  {value}
                </p>
              </div>
            ))}
          </div>
          {pendingToday > 0 ? (
            <Link
              href={viewHref("hours")}
              className="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-[8px] bg-[#AB6E3C] px-3 text-sm font-medium text-white hover:bg-[#8A4E24]"
            >
              {t("today.reviewPending", { count: pendingToday })}
            </Link>
          ) : null}
        </section>
        <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
          <p
            className={cn(
              "text-xs font-semibold uppercase tracking-[0.16em]",
              MUTED_TEXT,
            )}
          >
            {t("today.nextTitle")}
          </p>
          <div className="mt-3 grid gap-2">
            <ActionLink
              href={viewHref("schedule")}
              icon={<CalendarDays className="h-4 w-4" />}
            >
              {t("today.openSchedule")}
            </ActionLink>
            {canManageAttendance ? (
              <ActionLink
                href={viewHref("scanner")}
                icon={<QrCode className="h-4 w-4" />}
              >
                {t("today.openKiosk")}
              </ActionLink>
            ) : null}
            {canManageAttendance ? (
              <ActionLink
                href={viewHref("hours")}
                icon={<CheckCircle2 className="h-4 w-4" />}
              >
                {t("today.openHours")}
              </ActionLink>
            ) : null}
            <ActionLink
              href={viewHref("performance")}
              icon={<WalletCards className="h-4 w-4" />}
            >
              {t("today.openPerformance")}
            </ActionLink>
          </div>
        </section>
      </aside>
    </div>
  );
}

function ScannerView({
  branchName,
  branchSubdomain,
  dailyDate,
  returnHref,
  onScanSuccess,
}: {
  branchName: string;
  branchSubdomain: string | null;
  dailyDate: string;
  returnHref: string;
  onScanSuccess: (credential: string) => Promise<ScanFeedback>;
}) {
  const t = useTranslations("owner.employees.branchWorkspace");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<ScanFeedback | null>(null);
  const [keepCameraOpen, setKeepCameraOpen] = useState(false);

  const submitManualCode = async () => {
    const code = manualCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      toast.error(t("scanner.manualCodeError"));
      return;
    }
    setSubmitting(true);
    try {
      const result = await onScanSuccess(code);
      setLastResult(result);
      if (result.ok) setManualCode("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className={cn("rounded-[10px] p-5", GLASS_PANEL)}>
        <div>
          <div>
            <p
              className={cn(
                "text-xs font-semibold uppercase tracking-[0.16em]",
                MUTED_TEXT,
              )}
            >
              {t("scanner.eyebrow")}
            </p>
            <h1 className={cn("mt-2 text-3xl font-semibold", DARK_TEXT)}>
              {t("scanner.title")}
            </h1>
            <p className={cn("mt-2 max-w-2xl text-sm", MUTED_TEXT)}>
              {branchName}
              {branchSubdomain ? ` · ${branchSubdomain}` : ""} · {dailyDate}
            </p>
          </div>
          <Link
            href={returnHref}
            className={cn(
              "inline-flex min-h-10 items-center justify-center rounded-[8px] px-3 text-sm font-medium",
              GLASS_BUTTON,
            )}
          >
            {t("scanner.backToToday")}
          </Link>
        </div>
      </div>

      <div className={cn("rounded-[10px] p-5", GLASS_PANEL)}>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <p className={cn("max-w-2xl text-sm", MUTED_TEXT)}>
              {t("scanner.description")}
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <Button
                type="button"
                className="h-14 rounded-[10px] bg-[#AB6E3C] text-base text-white hover:bg-[#8A4E24]"
                onClick={() => {
                  setKeepCameraOpen(false);
                  setScannerOpen(true);
                }}
              >
                <QrCode className="h-5 w-5" />
                {t("scanner.openCamera")}
              </Button>
              <Button
                type="button"
                variant="outline"
                className={cn("h-14 rounded-[10px] text-base", GLASS_BUTTON)}
                onClick={() => {
                  setKeepCameraOpen(true);
                  setScannerOpen(true);
                }}
              >
                <QrCode className="h-5 w-5" />
                {t("scanner.openContinuousCamera")}
              </Button>
            </div>
            <p className={cn("mt-3 text-xs", MUTED_TEXT)}>
              {t("scanner.cameraModeHint")}
            </p>
          </div>

          <div className={cn("rounded-[10px] p-4", GLASS_SUB_PANEL)}>
            <Label className={MUTED_TEXT}>{t("scanner.manualCodeLabel")}</Label>
            <Input
              value={manualCode}
              onChange={(event) =>
                setManualCode(
                  event.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                    .slice(0, 6),
                )
              }
              className={cn(
                "mt-2 h-14 font-mono text-2xl tracking-[0.2em]",
                GLASS_INPUT,
              )}
              placeholder="ABC123"
              inputMode="text"
              autoCapitalize="characters"
            />
            <Button
              type="button"
              className="mt-3 h-12 w-full rounded-[8px] bg-[#2E2117] text-white hover:bg-[#493322]"
              onClick={() => void submitManualCode()}
              disabled={submitting}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t("scanner.submitCode")}
            </Button>
            <p className={cn("mt-3 text-xs", MUTED_TEXT)}>
              {t("scanner.resultHint")}
            </p>
            {lastResult ? (
              <div
                className={cn(
                  "mt-3 rounded-[8px] px-3 py-2 text-sm font-medium",
                  lastResult.ok
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-red-100 text-red-800",
                )}
                role="status"
                aria-live="polite"
              >
                {lastResult.message}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <QRScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanSuccess={async (decodedText) => {
          const result = await onScanSuccess(decodedText);
          setLastResult(result);
          return result;
        }}
        continuous={keepCameraOpen}
      />
    </section>
  );
}

function StaffDirectoryView({
  visibleEmployees,
  payrollCurrency,
  locale,
  onViewEmployee,
}: {
  visibleEmployees: Array<
    OrgEmployee & { payroll: BranchTeamEmployeeSummary | null }
  >;
  payrollCurrency: string;
  locale: string;
  onViewEmployee: (employeeId: string) => void;
}) {
  const t = useTranslations("owner.employees.branchWorkspace");
  const tRoles = useTranslations("owner.employees.roles");

  return (
    <section className={cn("overflow-hidden rounded-[10px]", GLASS_PANEL)}>
      <div className="border-b border-[#6B4B32]/10 p-4">
        <p
          className={cn(
            "text-xs font-semibold uppercase tracking-[0.16em]",
            MUTED_TEXT,
          )}
        >
          {t("staff.eyebrow")}
        </p>
        <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
          {t("staff.title")}
        </h2>
        <p className={cn("mt-1 text-sm", MUTED_TEXT)}>
          {t("staff.description")}
        </p>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {[
                t("table.staff"),
                t("table.role"),
                t("table.approved"),
                t("table.pending"),
                t("table.payroll"),
                t("table.action"),
              ].map((column, index) => (
                <TableHead
                  key={column}
                  className={cn(
                    index === 5 ? "text-right" : "",
                    GLASS_TABLE_HEAD,
                  )}
                >
                  {column}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleEmployees.map((employee) => (
              <TableRow
                key={employee.employee_id}
                className="border-[#6B4B32]/10 hover:bg-[#F1DDC0]/45"
              >
                <EmployeeNameCell name={employee.name} email={employee.email} />
                <TableCell className={cn("py-3 text-sm", MUTED_TEXT)}>
                  {tRoles(employee.job_title as JobTitle)}
                </TableCell>
                <TableCell
                  className={cn("py-3 text-sm tabular-nums", DARK_TEXT)}
                >
                  {formatHours(employee.payroll?.approvedHours ?? 0)}
                </TableCell>
                <TableCell
                  className={cn("py-3 text-sm tabular-nums", MUTED_TEXT)}
                >
                  {formatHours(employee.payroll?.pendingHours ?? 0)}
                </TableCell>
                <TableCell
                  className={cn(
                    "py-3 text-sm font-semibold tabular-nums",
                    DARK_TEXT,
                  )}
                >
                  {employee.payroll?.estimatedPayroll != null
                    ? formatMoney(
                        employee.payroll.estimatedPayroll,
                        payrollCurrency,
                        locale,
                      )
                    : t("table.needsRate")}
                </TableCell>
                <TableCell className="py-3 text-right">
                  <ViewButton
                    onClick={() => onViewEmployee(employee.employee_id)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function ScheduleView({
  branchId,
  monthKey,
  dailyDate,
  payroll,
  visibleEmployees,
  dailySummaryByEmployeeId,
  locale,
  canManageEmployees,
  canManageAttendance,
  selectMonth,
  onScheduleChanged,
}: {
  branchId: string;
  monthKey: string;
  dailyDate: string;
  payroll: BranchTeamPayrollData;
  visibleEmployees: Array<
    OrgEmployee & { payroll: BranchTeamEmployeeSummary | null }
  >;
  dailySummaryByEmployeeId: Map<string, DailySummary>;
  locale: string;
  canManageEmployees: boolean;
  canManageAttendance: boolean;
  selectMonth: (monthKey: string) => void;
  onScheduleChanged: () => void;
}) {
  const t = useTranslations("owner.employees.branchWorkspace");
  const tRoles = useTranslations("owner.employees.roles");
  const calendarDays = buildCalendarDays(monthKey);
  const firstDate = calendarDays[0]?.date ?? `${monthKey}-01`;
  const [selectedDate, setSelectedDate] = useState(
    dailyDate.startsWith(monthKey) ? dailyDate : firstDate,
  );
  const [scheduleMode, setScheduleMode] = useState<ScheduleDisplayMode>("week");
  const firstMonthWeekStart = startOfIsoWeek(firstDate);
  const lastMonthWeekStart = startOfIsoWeek(
    calendarDays[calendarDays.length - 1]?.date ?? firstDate,
  );
  const [selectedWeekStart, setSelectedWeekStart] = useState(() =>
    initialWeekStartForMonth(monthKey, dailyDate),
  );
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [form, setForm] = useState<ScheduleFormState>({
    mode: "add",
    scheduleId: null,
    employeeId: visibleEmployees[0]?.employee_id ?? "",
    startTime: "10:30",
    endTime: "16:00",
  });
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [deletingScheduleId, setDeletingScheduleId] = useState<string | null>(
    null,
  );
  const firstWeekdayOffset = calendarDays[0]?.weekday
    ? calendarDays[0].weekday - 1
    : 0;
  const calendarCells = [
    ...Array.from({ length: firstWeekdayOffset }, () => null),
    ...calendarDays,
  ];
  const selectedWeekDays = buildWeekDays(selectedWeekStart);
  const selectedDay =
    selectedWeekDays.find((day) => day.date === selectedDate) ??
    calendarDays.find((day) => day.date === selectedDate) ??
    calendarDays[0];
  const selectedWeekday = selectedDay?.weekday ?? 1;
  const selectedDayIsToday = selectedDay?.date === dailyDate;
  const selectedDayLabel = selectedDay
    ? new Intl.DateTimeFormat(locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }).format(new Date(`${selectedDay.date}T00:00:00`))
    : payroll.monthLabel;
  const weekRangeLabel = t("scheduleCalendar.weekRange", {
    start: formatDate(selectedWeekDays[0]?.date ?? selectedWeekStart, locale),
    end: formatDate(
      selectedWeekDays[selectedWeekDays.length - 1]?.date ?? selectedWeekStart,
      locale,
    ),
  });
  const canGoPreviousWeek = selectedWeekStart > firstMonthWeekStart;
  const canGoNextWeek = selectedWeekStart < lastMonthWeekStart;

  useEffect(() => {
    const selectedDateInVisibleWeek = selectedWeekDays.some(
      (day) => day.date === selectedDate,
    );
    if (!selectedDate.startsWith(monthKey) && !selectedDateInVisibleWeek) {
      setSelectedDate(dailyDate.startsWith(monthKey) ? dailyDate : firstDate);
    }
  }, [dailyDate, firstDate, monthKey, selectedDate, selectedWeekDays]);

  useEffect(() => {
    const nextWeekStart = initialWeekStartForMonth(monthKey, dailyDate);
    if (
      selectedWeekStart < firstMonthWeekStart ||
      selectedWeekStart > lastMonthWeekStart
    ) {
      setSelectedWeekStart(nextWeekStart);
    }
  }, [
    dailyDate,
    firstMonthWeekStart,
    lastMonthWeekStart,
    monthKey,
    selectedWeekStart,
  ]);

  const shiftsForWeekday = (weekday: number) =>
    visibleEmployees
      .flatMap((employee) => {
        const slots =
          employee.payroll?.weeklySchedule.filter(
            (slot) => slot.weekday === weekday,
          ) ?? [];
        return slots.map((slot) => ({ employee, slot }));
      })
      .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime));

  const selectedShifts = shiftsForWeekday(selectedWeekday);
  const scheduledEmployeeIds = new Set(
    selectedShifts.map(({ employee }) => employee.employee_id),
  );
  const selectedScheduledEmployees = visibleEmployees
    .map((employee) => ({
      employee,
      slots:
        employee.payroll?.weeklySchedule.filter(
          (slot) => slot.weekday === selectedWeekday,
        ) ?? [],
    }))
    .filter(({ slots }) => slots.length > 0);
  const isScheduleLockedForEmployee = useCallback(
    (employeeId: string) =>
      selectedDayIsToday &&
      (!canManageAttendance ||
        Boolean(dailySummaryByEmployeeId.get(employeeId)?.last_check_out)),
    [canManageAttendance, dailySummaryByEmployeeId, selectedDayIsToday],
  );
  const scheduleFormEmployees = useMemo(
    () =>
      visibleEmployees.filter(
        (employee) => !isScheduleLockedForEmployee(employee.employee_id),
      ),
    [isScheduleLockedForEmployee, visibleEmployees],
  );
  const roleCounts = roleCountsForShifts(selectedShifts);
  const weekdaySummaries = WEEKDAYS.map((weekday) => {
    const shifts = shiftsForWeekday(weekday);
    const counts = roleCountsForShifts(shifts);
    return {
      weekday,
      shifts,
      counts,
      scheduledCount: new Set(
        shifts.map(({ employee }) => employee.employee_id),
      ).size,
    };
  });
  const employeeWeekRows = visibleEmployees.map((employee) => ({
    employee,
    slotsByWeekday: WEEKDAYS.map((weekday) => ({
      weekday,
      slots:
        employee.payroll?.weeklySchedule
          .filter((slot) => slot.weekday === weekday)
          .sort((a, b) => a.startTime.localeCompare(b.startTime)) ?? [],
    })),
  }));

  useEffect(() => {
    const selectedEmployeeCanBeScheduled = scheduleFormEmployees.some(
      (employee) => employee.employee_id === form.employeeId,
    );
    const nextEmployeeId = scheduleFormEmployees[0]?.employee_id ?? "";
    if (!selectedEmployeeCanBeScheduled && form.employeeId !== nextEmployeeId) {
      setForm((current) => ({
        ...current,
        employeeId: nextEmployeeId,
      }));
    }
  }, [form.employeeId, scheduleFormEmployees]);

  const resetScheduleForm = () => {
    setForm({
      mode: "add",
      scheduleId: null,
      employeeId: scheduleFormEmployees[0]?.employee_id ?? "",
      startTime: "10:30",
      endTime: "16:00",
    });
  };

  const startEditingSlot = (
    employeeId: string,
    slot: BranchTeamEmployeeSummary["weeklySchedule"][number],
  ) => {
    if (isScheduleLockedForEmployee(employeeId)) {
      toast.error(t("schedulePlanner.todayScheduleLocked"));
      return;
    }
    setForm({
      mode: "edit",
      scheduleId: slot.id,
      employeeId,
      startTime: normalizeTimeForInput(slot.startTime),
      endTime: normalizeTimeForInput(slot.endTime),
    });
  };

  const saveScheduleSlot = async () => {
    if (!form.employeeId || !form.startTime || !form.endTime) {
      toast.error(t("schedulePlanner.formMissing"));
      return;
    }
    if (isScheduleLockedForEmployee(form.employeeId)) {
      toast.error(t("schedulePlanner.todayScheduleLocked"));
      return;
    }

    setSavingSchedule(true);
    try {
      const url =
        form.mode === "edit" && form.scheduleId
          ? `/api/v1/owner/organization/restaurants/${branchId}/schedules/${form.scheduleId}`
          : `/api/v1/owner/organization/restaurants/${branchId}/schedules`;
      const response = await fetch(url, {
        method: form.mode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: form.employeeId,
          weekday: selectedWeekday,
          start_time: form.startTime,
          end_time: form.endTime,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? t("schedulePlanner.saveError"));
      }
      toast.success(
        form.mode === "edit"
          ? t("schedulePlanner.updateSuccess")
          : t("schedulePlanner.addSuccess"),
      );
      resetScheduleForm();
      onScheduleChanged();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("schedulePlanner.saveError"),
      );
    } finally {
      setSavingSchedule(false);
    }
  };

  const removeScheduleSlot = async (scheduleId: string) => {
    if (!window.confirm(t("schedulePlanner.confirmRemove"))) return;
    setDeletingScheduleId(scheduleId);
    try {
      const response = await fetch(
        `/api/v1/owner/organization/restaurants/${branchId}/schedules/${scheduleId}`,
        { method: "DELETE" },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? t("schedulePlanner.deleteError"));
      }
      toast.success(t("schedulePlanner.deleteSuccess"));
      if (form.scheduleId === scheduleId) resetScheduleForm();
      onScheduleChanged();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("schedulePlanner.deleteError"),
      );
    } finally {
      setDeletingScheduleId(null);
    }
  };

  return (
    <div className="space-y-4">
      <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p
              className={cn(
                "text-xs font-semibold uppercase tracking-[0.16em]",
                MUTED_TEXT,
              )}
            >
              {t("scheduleCalendar.eyebrow")}
            </p>
            <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
              {t("scheduleCalendar.title")}
            </h2>
            <p className={cn("mt-1 text-sm", MUTED_TEXT)}>
              {t("scheduleCalendar.hint")}
            </p>
          </div>
        </div>
      </section>

      <div className="space-y-4">
        <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p
                className={cn(
                  "text-xs font-semibold uppercase tracking-[0.16em]",
                  MUTED_TEXT,
                )}
              >
                {t("scheduleCalendar.demandTitle")}
              </p>
              <p className={cn("mt-1 max-w-2xl text-sm", MUTED_TEXT)}>
                {t("scheduleCalendar.demandHint")}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div
                className={cn(
                  "flex h-9 items-center gap-2 rounded-[8px] px-3",
                  GLASS_SUB_PANEL,
                )}
              >
                <CalendarDays className="h-4 w-4 text-[#A95F2F]" />
                <Input
                  type="month"
                  value={monthKey}
                  onChange={(event) => selectMonth(event.target.value)}
                  className="h-8 border-0 bg-transparent px-0 text-sm text-[#2E2117] shadow-none focus-visible:ring-0"
                />
              </div>
              {scheduleMode === "week" ? (
                <div className="flex h-9 items-center overflow-hidden rounded-[8px] border border-[#6B4B32]/12 bg-[#FFF8EC]">
                  <button
                    type="button"
                    className="flex h-9 w-9 items-center justify-center text-[#6B4B32] transition-colors hover:bg-[#F1DDC0] disabled:cursor-not-allowed disabled:opacity-35"
                    onClick={() =>
                      setSelectedWeekStart(addDays(selectedWeekStart, -7))
                    }
                    disabled={!canGoPreviousWeek}
                    aria-label={t("scheduleCalendar.previousWeek")}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-[128px] px-3 text-center text-xs font-semibold text-[#2E2117]">
                    {weekRangeLabel}
                  </span>
                  <button
                    type="button"
                    className="flex h-9 w-9 items-center justify-center text-[#6B4B32] transition-colors hover:bg-[#F1DDC0] disabled:cursor-not-allowed disabled:opacity-35"
                    onClick={() =>
                      setSelectedWeekStart(addDays(selectedWeekStart, 7))
                    }
                    disabled={!canGoNextWeek}
                    aria-label={t("scheduleCalendar.nextWeek")}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              ) : null}
              <div className="grid grid-cols-2 overflow-hidden rounded-[8px] border border-[#6B4B32]/12 bg-[#FFF8EC] p-1">
                {(["week", "month"] as ScheduleDisplayMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={cn(
                      "h-8 rounded-[6px] px-3 text-xs font-semibold transition-colors",
                      scheduleMode === mode
                        ? "bg-[#AB6E3C] text-white"
                        : "text-[#7D6A58] hover:bg-[#F1DDC0] hover:text-[#2E2117]",
                    )}
                    onClick={() => setScheduleMode(mode)}
                  >
                    {t(
                      `scheduleCalendar.${mode === "week" ? "weekView" : "monthView"}`,
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4">
            {payroll.demand.totalOrders > 0 ? (
              <div className="space-y-1.5">
                <div className="grid grid-cols-[46px_repeat(7,minmax(0,1fr))] gap-1 text-[9px] text-[#7D6A58] sm:grid-cols-[64px_repeat(7,minmax(0,1fr))]">
                  <span />
                  {WEEKDAYS.map((weekday) => (
                    <span key={weekday} className="text-center">
                      <span className="block font-semibold text-[#2E2117]">
                        {t(`weekdays.${weekday}`)}
                      </span>
                    </span>
                  ))}
                </div>
                {DEMAND_HOURS.map((hour) => (
                  <div
                    key={hour}
                    className="grid grid-cols-[46px_repeat(7,minmax(0,1fr))] items-center gap-1 sm:grid-cols-[64px_repeat(7,minmax(0,1fr))]"
                  >
                    <span className="text-[10px] font-semibold tabular-nums text-[#2E2117]">
                      {hour}:00
                    </span>
                    {WEEKDAYS.map((weekday) => {
                      const entry = demandHour(payroll.demand, weekday, hour);
                      const intensity = entry?.intensity ?? 0;
                      return (
                        <span
                          key={`${weekday}-${hour}`}
                          className="h-5 rounded-[4px] border border-[#6B4B32]/5"
                          title={`${entry?.orderCount ?? 0} ${t("scheduleCalendar.orders")}`}
                          style={{
                            backgroundColor:
                              intensity > 0
                                ? `rgba(171, 110, 60, ${0.14 + intensity * 0.68})`
                                : "rgba(107, 75, 50, 0.08)",
                          }}
                        />
                      );
                    })}
                  </div>
                ))}
                <p className={cn("pt-2 text-xs", MUTED_TEXT)}>
                  {t("scheduleCalendar.demandSource", {
                    count: payroll.demand.totalOrders,
                  })}
                </p>
              </div>
            ) : (
              <p
                className={cn(
                  "rounded-[8px] p-3 text-sm",
                  GLASS_SUB_PANEL,
                  MUTED_TEXT,
                )}
              >
                {t("scheduleCalendar.noDemandHistory")}
              </p>
            )}
          </div>
        </section>

        {scheduleMode === "week" ? (
          <section className="space-y-3">
            <div
              className={cn(
                "hidden overflow-hidden rounded-[10px] lg:block",
                GLASS_PANEL,
              )}
            >
              <div className="grid grid-cols-[180px_repeat(7,minmax(0,1fr))] border-b border-[#6B4B32]/10 bg-[#EAD7BE]">
                <div className="px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#7D6A58]">
                  {t("table.staff")}
                </div>
                {selectedWeekDays.map((day) => {
                  const summary = weekdaySummaries[day.weekday - 1];
                  return (
                    <button
                      key={day.date}
                      type="button"
                      className="border-l border-[#6B4B32]/10 px-3 py-2 text-left transition-colors hover:bg-[#F1DDC0]"
                      onClick={() => {
                        setSelectedDate(day.date);
                        resetScheduleForm();
                        setPlannerOpen(true);
                      }}
                    >
                      <p className="text-sm font-semibold text-[#2E2117]">
                        {t(`weekdays.${day.weekday}`)}
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold tabular-nums text-[#6B4B32]">
                        {formatDate(day.date, locale)}
                      </p>
                      <p className={cn("mt-0.5 text-[11px]", MUTED_TEXT)}>
                        {t("scheduleCalendar.daySummary", {
                          shifts: summary.shifts.length,
                          staff: summary.scheduledCount,
                        })}
                      </p>
                    </button>
                  );
                })}
              </div>
              {employeeWeekRows.map(({ employee, slotsByWeekday }) => (
                <div
                  key={employee.employee_id}
                  className="grid grid-cols-[180px_repeat(7,minmax(0,1fr))] border-b border-[#6B4B32]/10 last:border-b-0"
                >
                  <div className="px-3 py-3">
                    <p className="truncate text-sm font-semibold text-[#2E2117]">
                      {employee.name}
                    </p>
                    <p className={cn("mt-0.5 truncate text-xs", MUTED_TEXT)}>
                      {tRoles(employee.job_title as JobTitle)}
                    </p>
                  </div>
                  {slotsByWeekday.map(({ weekday, slots }) => {
                    const targetDay = selectedWeekDays[weekday - 1];
                    return (
                      <button
                        key={`${employee.employee_id}-${weekday}`}
                        type="button"
                        className="min-h-[64px] border-l border-[#6B4B32]/10 px-2 py-2 text-left transition-colors hover:bg-[#F1DDC0]/70"
                        onClick={() => {
                          setSelectedDate(targetDay.date);
                          resetScheduleForm();
                          setPlannerOpen(true);
                        }}
                      >
                        {slots.length > 0 ? (
                          <div className="space-y-1">
                            {slots.map((slot) => (
                              <p
                                key={slot.id}
                                className="truncate rounded-[6px] bg-[#AB6E3C]/10 px-2 py-1 text-[11px] font-semibold text-[#6B4B32]"
                              >
                                {shiftLabel(slot)}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <span className={cn("text-[11px]", MUTED_TEXT)}>
                            {t("scheduleCalendar.off")}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="grid gap-2 lg:hidden">
              {weekdaySummaries.map(
                ({ weekday, shifts, counts, scheduledCount }) => (
                  <button
                    key={weekday}
                    type="button"
                    className={cn(
                      "rounded-[10px] p-3 text-left transition-colors hover:bg-[#F1DDC0]",
                      GLASS_PANEL,
                    )}
                    onClick={() => {
                      const targetDay = selectedWeekDays[weekday - 1];
                      setSelectedDate(targetDay.date);
                      resetScheduleForm();
                      setPlannerOpen(true);
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className={cn("text-base font-semibold", DARK_TEXT)}>
                          {t(`weekdays.${weekday}`)}
                        </p>
                        <p className="mt-1 text-xs font-semibold tabular-nums text-[#6B4B32]">
                          {formatDate(
                            selectedWeekDays[weekday - 1]?.date ??
                              selectedWeekStart,
                            locale,
                          )}
                        </p>
                        <p className={cn("mt-1 text-xs", MUTED_TEXT)}>
                          {t("scheduleCalendar.daySummary", {
                            shifts: shifts.length,
                            staff: scheduledCount,
                          })}
                        </p>
                      </div>
                      <div className="flex max-w-[46%] flex-wrap justify-end gap-1">
                        {JOB_TITLES.filter(
                          (jobTitle) => (counts[jobTitle] ?? 0) > 0,
                        ).map((jobTitle) => (
                          <span
                            key={jobTitle}
                            className="rounded-[6px] bg-[#AB6E3C]/10 px-2 py-1 text-[10px] text-[#6B4B32]"
                          >
                            {tRoles(jobTitle)} {counts[jobTitle]}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="mt-3 space-y-1.5">
                      {shifts.length > 0 ? (
                        shifts.map(({ employee, slot }) => (
                          <div
                            key={`${weekday}-${employee.employee_id}-${slot.id}`}
                            className="flex items-center justify-between gap-2 rounded-[8px] bg-[#FFF8EC] px-3 py-2"
                          >
                            <p className="min-w-0 truncate text-sm font-semibold text-[#2E2117]">
                              {employee.name}
                            </p>
                            <p className={cn("shrink-0 text-xs", MUTED_TEXT)}>
                              {shiftLabel(slot)}
                            </p>
                          </div>
                        ))
                      ) : (
                        <p
                          className={cn(
                            "rounded-[8px] p-3 text-sm",
                            GLASS_SUB_PANEL,
                            MUTED_TEXT,
                          )}
                        >
                          {t("scheduleCalendar.emptyDay")}
                        </p>
                      )}
                    </div>
                  </button>
                ),
              )}
            </div>
          </section>
        ) : (
          <section
            className={cn("overflow-hidden rounded-[10px]", GLASS_PANEL)}
          >
            <div className="hidden grid-cols-7 border-b border-[#6B4B32]/10 bg-[#EAD7BE] lg:grid">
              {WEEKDAYS.map((weekday) => (
                <div
                  key={weekday}
                  className="px-2 py-2 text-center text-xs font-semibold text-[#6B4B32]"
                >
                  {t(`weekdays.${weekday}`)}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7">
              {calendarCells.map((day, index) => {
                if (!day) {
                  return (
                    <div
                      key={`empty-${index}`}
                      className="hidden min-h-[92px] border-b border-r border-[#6B4B32]/10 bg-[#F8EDDA]/45 lg:block"
                    />
                  );
                }
                const shifts = shiftsForWeekday(day.weekday);
                const counts = roleCountsForShifts(shifts);
                const scheduledCount = new Set(
                  shifts.map(({ employee }) => employee.employee_id),
                ).size;
                const selected = plannerOpen && day.date === selectedDate;

                return (
                  <button
                    key={day.date}
                    type="button"
                    className={cn(
                      "min-h-[86px] border-b border-r border-[#6B4B32]/10 p-3 text-left transition-colors lg:min-h-[112px]",
                      selected
                        ? "bg-[#AB6E3C]/15 ring-2 ring-inset ring-[#AB6E3C]/45"
                        : day.isToday
                          ? "bg-[#FFF8EC] hover:bg-[#F1DDC0]/70"
                          : "bg-[#F8EDDA] hover:bg-[#F1DDC0]/70",
                    )}
                    onClick={() => {
                      setSelectedDate(day.date);
                      resetScheduleForm();
                      setPlannerOpen(true);
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={cn(
                          "text-sm font-semibold tabular-nums",
                          DARK_TEXT,
                        )}
                      >
                        {day.day}
                      </span>
                    </div>
                    <p className={cn("mt-2 text-xs font-semibold", DARK_TEXT)}>
                      {t("scheduleCalendar.daySummary", {
                        shifts: shifts.length,
                        staff: scheduledCount,
                      })}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {JOB_TITLES.filter(
                        (jobTitle) => (counts[jobTitle] ?? 0) > 0,
                      ).map((jobTitle) => (
                        <span
                          key={`${day.date}-${jobTitle}`}
                          className="rounded-[5px] bg-[#AB6E3C]/10 px-1.5 py-0.5 text-[10px] text-[#6B4B32]"
                        >
                          {tRoles(jobTitle)} {counts[jobTitle]}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <Dialog open={plannerOpen} onOpenChange={setPlannerOpen}>
          <DialogContent
            className={cn(
              "max-h-[90vh] max-w-5xl overflow-y-auto rounded-[10px]",
              GLASS_PANEL,
            )}
          >
            <DialogHeader>
              <DialogTitle className={DARK_TEXT}>
                {selectedDayLabel}
              </DialogTitle>
              <DialogDescription className={MUTED_TEXT}>
                {t("schedulePlanner.recurringHint", {
                  weekday: t(`weekdays.${selectedWeekday}`),
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
              <div className="space-y-3">
                <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p
                        className={cn(
                          "text-xs font-semibold uppercase tracking-[0.16em]",
                          MUTED_TEXT,
                        )}
                      >
                        {t("schedulePlanner.eyebrow")}
                      </p>
                      <h3
                        className={cn("mt-1 text-lg font-semibold", DARK_TEXT)}
                      >
                        {selectedDayLabel}
                      </h3>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <div className={cn("rounded-[8px] p-3", GLASS_SUB_PANEL)}>
                      <p className={cn("text-xs", MUTED_TEXT)}>
                        {t("schedulePlanner.scheduledStaff")}
                      </p>
                      <p
                        className={cn(
                          "mt-1 text-xl font-semibold tabular-nums",
                          DARK_TEXT,
                        )}
                      >
                        {scheduledEmployeeIds.size}
                      </p>
                    </div>
                    <div className={cn("rounded-[8px] p-3", GLASS_SUB_PANEL)}>
                      <p className={cn("text-xs", MUTED_TEXT)}>
                        {t("schedulePlanner.shiftRows")}
                      </p>
                      <p
                        className={cn(
                          "mt-1 text-xl font-semibold tabular-nums",
                          DARK_TEXT,
                        )}
                      >
                        {selectedShifts.length}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <p
                      className={cn(
                        "text-xs font-semibold uppercase tracking-[0.14em]",
                        MUTED_TEXT,
                      )}
                    >
                      {t("schedulePlanner.coverage")}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {JOB_TITLES.map((jobTitle) => (
                        <span
                          key={jobTitle}
                          className="rounded-[7px] bg-[#FFF8EC] px-2.5 py-1.5 text-xs text-[#6B4B32]"
                        >
                          {tRoles(jobTitle)} {roleCounts[jobTitle] ?? 0}
                        </span>
                      ))}
                    </div>
                  </div>
                </section>

                {canManageEmployees ? (
                  <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
                    <div className="flex items-center gap-2">
                      <CalendarPlus className="h-4 w-4 text-[#A95F2F]" />
                      <h3 className={cn("text-sm font-semibold", DARK_TEXT)}>
                        {form.mode === "edit"
                          ? t("schedulePlanner.editTitle")
                          : t("schedulePlanner.addTitle")}
                      </h3>
                    </div>
                    <p className={cn("mt-1 text-xs", MUTED_TEXT)}>
                      {t("schedulePlanner.recurringHint", {
                        weekday: t(`weekdays.${selectedWeekday}`),
                      })}
                    </p>
                    <div className="mt-3 grid gap-3">
                      <div className="space-y-1.5">
                        <Label className={MUTED_TEXT}>{t("table.staff")}</Label>
                        <Select
                          value={form.employeeId}
                          onValueChange={(value) =>
                            setForm((current) => ({
                              ...current,
                              employeeId: value,
                            }))
                          }
                        >
                          <SelectTrigger
                            className={cn("h-10 rounded-[8px]", GLASS_INPUT)}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="border-[#B98A5B]/30 bg-[#FFF8EC] text-[#2E2117]">
                            {scheduleFormEmployees.map((employee) => (
                              <SelectItem
                                key={employee.employee_id}
                                value={employee.employee_id}
                              >
                                {employee.name} ·{" "}
                                {tRoles(employee.job_title as JobTitle)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {scheduleFormEmployees.length === 0 ? (
                          <p className={cn("text-xs", MUTED_TEXT)}>
                            {t("schedulePlanner.todayScheduleLocked")}
                          </p>
                        ) : null}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1.5">
                          <Label className={MUTED_TEXT}>
                            {t("schedulePlanner.start")}
                          </Label>
                          <Input
                            type="time"
                            className={GLASS_INPUT}
                            value={form.startTime}
                            onChange={(event) =>
                              setForm((current) => ({
                                ...current,
                                startTime: event.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className={MUTED_TEXT}>
                            {t("schedulePlanner.end")}
                          </Label>
                          <Input
                            type="time"
                            className={GLASS_INPUT}
                            value={form.endTime}
                            onChange={(event) =>
                              setForm((current) => ({
                                ...current,
                                endTime: event.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {form.mode === "edit" ? (
                          <Button
                            type="button"
                            variant="outline"
                            className={cn(
                              "h-10 flex-1 rounded-[8px]",
                              GLASS_BUTTON,
                            )}
                            onClick={resetScheduleForm}
                          >
                            {t("actions.cancel")}
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          className="h-10 flex-1 rounded-[8px] bg-[#AB6E3C] text-white hover:bg-[#8A4E24]"
                          onClick={() => void saveScheduleSlot()}
                          disabled={
                            savingSchedule || scheduleFormEmployees.length === 0
                          }
                        >
                          {savingSchedule ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : null}
                          {form.mode === "edit"
                            ? t("schedulePlanner.update")
                            : t("schedulePlanner.add")}
                        </Button>
                      </div>
                    </div>
                  </section>
                ) : null}
              </div>

              <div className="space-y-3">
                <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#A95F2F]" />
                    <h3 className={cn("text-sm font-semibold", DARK_TEXT)}>
                      {t("schedulePlanner.allStaffTitle")}
                    </h3>
                  </div>
                  <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
                    {selectedScheduledEmployees.length > 0 ? (
                      selectedScheduledEmployees.map(({ employee, slots }) => {
                        const summary = selectedDayIsToday
                          ? dailySummaryByEmployeeId.get(employee.employee_id)
                          : undefined;
                        const scheduleLocked = isScheduleLockedForEmployee(
                          employee.employee_id,
                        );
                        return (
                          <div
                            key={employee.employee_id}
                            className={cn("rounded-[8px] p-3", GLASS_SUB_PANEL)}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p
                                  className={cn(
                                    "text-sm font-semibold",
                                    DARK_TEXT,
                                  )}
                                >
                                  {employee.name}
                                </p>
                                <p className={cn("text-xs", MUTED_TEXT)}>
                                  {tRoles(employee.job_title as JobTitle)}
                                </p>
                              </div>
                              {summary ? (
                                <AttendanceBadge
                                  summary={summary}
                                  isToday={selectedDayIsToday}
                                />
                              ) : null}
                            </div>
                            <div className="mt-2 space-y-1">
                              {slots.map((slot) => (
                                <div
                                  key={slot.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-[7px] bg-[#F8EDDA] px-2 py-1.5 text-xs"
                                >
                                  <span className="font-medium tabular-nums text-[#2E2117]">
                                    {slot.startTime.slice(0, 5)}-
                                    {slot.endTime.slice(0, 5)}
                                    <span className={cn("ml-2", MUTED_TEXT)}>
                                      {formatHours(slot.hours)}
                                    </span>
                                  </span>
                                  {canManageEmployees && !scheduleLocked ? (
                                    <span className="flex gap-1">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 rounded-[6px] px-2 text-[#8A4E24] hover:bg-[#F1DDC0]"
                                        onClick={() =>
                                          startEditingSlot(
                                            employee.employee_id,
                                            slot,
                                          )
                                        }
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                        {t("schedulePlanner.edit")}
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 rounded-[6px] px-2 text-red-800 hover:bg-red-100"
                                        disabled={
                                          deletingScheduleId === slot.id
                                        }
                                        onClick={() =>
                                          void removeScheduleSlot(slot.id)
                                        }
                                      >
                                        {deletingScheduleId === slot.id ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <Trash2 className="h-3.5 w-3.5" />
                                        )}
                                        {t("schedulePlanner.remove")}
                                      </Button>
                                    </span>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                            {scheduleLocked ? (
                              <p className={cn("mt-2 text-xs", MUTED_TEXT)}>
                                {t("schedulePlanner.lockedAfterCheckout")}
                              </p>
                            ) : null}
                            {summary?.exception_notes ? (
                              <p className="mt-2 rounded-[7px] bg-amber-100 px-2 py-1.5 text-xs text-amber-900">
                                {summary.exception_notes}
                              </p>
                            ) : null}
                          </div>
                        );
                      })
                    ) : (
                      <p
                        className={cn(
                          "rounded-[8px] p-4 text-sm",
                          GLASS_SUB_PANEL,
                          MUTED_TEXT,
                        )}
                      >
                        {t("schedulePlanner.noScheduledStaff")}
                      </p>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}

function PerformanceView({
  visibleEmployees,
  payroll,
  payrollCurrency,
  locale,
  ownerPeopleHref,
  missingRatesText,
}: {
  visibleEmployees: Array<
    OrgEmployee & { payroll: BranchTeamEmployeeSummary | null }
  >;
  payroll: BranchTeamPayrollData;
  payrollCurrency: string;
  locale: string;
  ownerPeopleHref: string;
  missingRatesText: string;
}) {
  const t = useTranslations("owner.employees.branchWorkspace");

  return (
    <div className="space-y-4">
      <section className="grid gap-3 md:grid-cols-[1fr_220px_220px]">
        <div className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
          <p
            className={cn(
              "text-xs font-semibold uppercase tracking-[0.16em]",
              MUTED_TEXT,
            )}
          >
            {t("performanceView.eyebrow")}
          </p>
          <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
            {t("performanceView.title")}
          </h2>
          <p className={cn("mt-1 text-sm", MUTED_TEXT)}>
            {t("performanceView.hint", { month: payroll.monthLabel })}
          </p>
        </div>
        {[
          [t("metrics.approved"), formatHours(payroll.totals.approvedHours)],
          [
            t("metrics.payroll"),
            payroll.totals.estimatedPayroll != null
              ? formatMoney(
                  payroll.totals.estimatedPayroll,
                  payrollCurrency,
                  locale,
                )
              : t("metrics.needsRates"),
          ],
        ].map(([label, value]) => (
          <div key={label} className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
            <p className={cn("text-xs", MUTED_TEXT)}>{label}</p>
            <p
              className={cn(
                "mt-2 text-xl font-semibold tabular-nums",
                DARK_TEXT,
              )}
            >
              {value}
            </p>
          </div>
        ))}
      </section>

      <DataTable
        emptyText={t("empty.noEmployees")}
        columns={[
          t("table.staff"),
          t("table.approved"),
          t("table.pending"),
          t("table.scheduled"),
          t("table.payroll"),
          t("table.status"),
        ]}
      >
        {visibleEmployees.map((employee) => (
          <TableRow
            key={employee.employee_id}
            className="border-[#6B4B32]/10 hover:bg-[#F1DDC0]/45"
          >
            <EmployeeNameCell name={employee.name} email={employee.email} />
            <TableCell className="py-3 text-sm tabular-nums text-[#6F8E51]">
              {formatHours(employee.payroll?.approvedHours ?? 0)}
            </TableCell>
            <TableCell className={cn("py-3 text-sm tabular-nums", MUTED_TEXT)}>
              {formatHours(employee.payroll?.pendingHours ?? 0)}
            </TableCell>
            <TableCell className={cn("py-3 text-sm tabular-nums", MUTED_TEXT)}>
              {formatHours(employee.payroll?.monthlyScheduledHours ?? 0)}
            </TableCell>
            <TableCell
              className={cn(
                "py-3 text-sm font-semibold tabular-nums",
                DARK_TEXT,
              )}
            >
              {employee.payroll?.estimatedPayroll != null
                ? formatMoney(
                    employee.payroll.estimatedPayroll,
                    payrollCurrency,
                    locale,
                  )
                : t("table.needsRate")}
            </TableCell>
            <TableCell className="py-3">
              <StatusBadge employee={employee.payroll} />
            </TableCell>
          </TableRow>
        ))}
      </DataTable>

      <div
        className={cn(
          "flex flex-col gap-2 rounded-[8px] p-3 sm:flex-row sm:items-center sm:justify-between",
          GLASS_SUB_PANEL,
        )}
      >
        <div>
          <p className={cn("text-sm font-semibold", DARK_TEXT)}>
            {t("payrollClose.title")}
          </p>
          <p className={cn("mt-1 text-xs", MUTED_TEXT)}>
            {payroll.totals.pendingSummaries > 0
              ? t("payrollClose.pendingBody", {
                  count: payroll.totals.pendingSummaries,
                })
              : payroll.totals.missingRateRoles.length > 0
                ? t("metrics.missingRates", { roles: missingRatesText })
                : t("payrollClose.readyBody")}
          </p>
        </div>
        <Link
          href={ownerPeopleHref}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-[8px] bg-[#AB6E3C] px-3 text-sm font-medium text-white hover:bg-[#8A4E24]"
        >
          <WalletCards className="h-4 w-4" />
          {t("actions.openOwnerPayroll")}
        </Link>
      </div>
    </div>
  );
}

function ActionLink({
  href,
  icon,
  children,
}: {
  href: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-10 items-center gap-2 rounded-[8px] px-3 text-sm font-medium transition-colors",
        GLASS_BUTTON,
      )}
    >
      {icon}
      {children}
    </Link>
  );
}

function EmployeeNameCell({
  name,
  email,
  detail,
}: {
  name: string;
  email?: string;
  detail?: string;
}) {
  const secondary = detail ?? email;
  return (
    <TableCell className="py-3">
      <p className={cn("font-semibold", DARK_TEXT)}>{name}</p>
      {secondary ? (
        <p className={cn("text-xs", MUTED_TEXT)}>{secondary}</p>
      ) : null}
    </TableCell>
  );
}

function AttendanceBadge({
  summary,
  isToday = false,
}: {
  summary: DailySummary | undefined;
  isToday?: boolean;
}) {
  const t = useTranslations("owner.employees.branchWorkspace.today.status");

  if (!summary) {
    return (
      <Badge className="rounded-[6px] bg-stone-200 text-stone-700 hover:bg-stone-200">
        {t("notRecorded")}
      </Badge>
    );
  }

  const isOpenToday = Boolean(
    isToday &&
    summary.first_check_in &&
    !summary.last_check_out &&
    summary.status !== "correction_pending",
  );

  if (summary.last_check_out) {
    return (
      <Badge
        title={summary.exception_notes ?? undefined}
        className="rounded-[6px] bg-emerald-100 text-emerald-800 hover:bg-emerald-100"
      >
        {t("checkedOut")}
      </Badge>
    );
  }

  if (summary.first_check_in) {
    return (
      <Badge
        title={summary.exception_notes ?? undefined}
        className={cn(
          "rounded-[6px]",
          summary.has_exception || summary.status === "correction_pending"
            ? "bg-amber-100 text-amber-800 hover:bg-amber-100"
            : "bg-[#AB6E3C]/10 text-[#8A4E24] hover:bg-[#AB6E3C]/10",
        )}
      >
        {t("checkedIn")}
      </Badge>
    );
  }

  if (
    (summary.has_exception && !isOpenToday) ||
    summary.status === "correction_pending"
  ) {
    return (
      <Badge className="rounded-[6px] bg-amber-100 text-amber-800 hover:bg-amber-100">
        {t("exception")}
      </Badge>
    );
  }

  return (
    <Badge className="rounded-[6px] bg-stone-200 text-stone-700 hover:bg-stone-200">
      {t("scheduled")}
    </Badge>
  );
}

function StatusBadge({
  employee,
}: {
  employee: BranchTeamEmployeeSummary | null;
}) {
  const t = useTranslations("owner.employees.branchWorkspace.status");

  if (!employee) {
    return (
      <Badge className="rounded-[6px] bg-stone-200 text-stone-700 hover:bg-stone-200">
        {t("noData")}
      </Badge>
    );
  }

  if (employee.pendingSummaries > 0) {
    return (
      <Badge className="rounded-[6px] bg-orange-100 text-orange-800 hover:bg-orange-100">
        {t("needsReview")}
      </Badge>
    );
  }

  if (employee.hasException) {
    return (
      <Badge className="rounded-[6px] bg-amber-100 text-amber-800 hover:bg-amber-100">
        {t("exception")}
      </Badge>
    );
  }

  return (
    <Badge className="rounded-[6px] bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
      {t("ready")}
    </Badge>
  );
}

function ViewButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("owner.employees.branchWorkspace.actions");

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="rounded-[8px] text-[#8A4E24] hover:bg-[#F1DDC0]/70 hover:text-[#2E2117]"
      onClick={onClick}
    >
      <Eye className="h-4 w-4" />
      {t("view")}
    </Button>
  );
}

function DataTable({
  columns,
  emptyText,
  children,
}: {
  columns: string[];
  emptyText: string;
  children: ReactNode;
}) {
  const hasRows = Array.isArray(children)
    ? children.length > 0
    : Boolean(children);

  return (
    <section className={cn("overflow-hidden rounded-[10px]", GLASS_PANEL)}>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {columns.map((column, index) => (
                <TableHead
                  key={column}
                  className={cn(
                    index === 0 ? "min-w-[220px]" : "",
                    index === columns.length - 1 ? "text-right" : "",
                    GLASS_TABLE_HEAD,
                  )}
                >
                  {column}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {hasRows ? (
              children
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className={cn("py-10 text-center text-sm", MUTED_TEXT)}
                >
                  {emptyText}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
