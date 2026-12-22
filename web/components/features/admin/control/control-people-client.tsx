"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarPlus,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  WalletCards,
} from "lucide-react";
import { toast } from "sonner";
import {
  MembersPanel,
  type OrgBranch,
} from "@/components/features/admin/organization/MembersPanel";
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
import { Textarea } from "@/components/ui/textarea";
import type { BranchTeamPayrollData } from "@/lib/server/control/branch-team";
import type { BranchTeamEmployeeSummary } from "@/lib/server/control/branch-team";
import type { BranchSalaryEmployeePayment } from "@/lib/server/control/salary-payments";
import { cn } from "@/lib/utils";
import type {
  ApiOrganizationMember,
  ApiPendingInvite,
  OrgEmployee,
} from "@/shared/types/organization";

interface ControlPeopleClientProps {
  locale: string;
  members: ApiOrganizationMember[];
  pendingInvites: ApiPendingInvite[];
  branches: OrgBranch[];
  employees: OrgEmployee[];
  selectedBranchId: string | null;
  selectedTeamPayroll: BranchTeamPayrollData | null;
  salaryPayments: BranchSalaryEmployeePayment[];
  dailyDate: string;
  currency: string;
  canManage: boolean;
  canViewEmployees: boolean;
  canCloseSalary: boolean;
}

type JobTitle = "manager" | "chef" | "server" | "cashier" | "part_time";
type PeopleWorkspaceView =
  | "directory"
  | "schedule"
  | "attendance"
  | "payroll"
  | "access";
type ScheduleDisplayMode = "week" | "month";

interface ScheduleFormState {
  mode: "add" | "edit";
  scheduleId: string | null;
  employeeId: string;
  startTime: string;
  endTime: string;
}

interface CalendarDay {
  date: string;
  day: number;
  weekday: number;
  isToday: boolean;
}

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

const GLASS_PANEL =
  "border border-[rgba(241,220,196,0.14)] bg-[#1A130D]/72 text-[#FFF8EE] shadow-xl shadow-[#080705]/25 backdrop-blur-xl";
const GLASS_SUB_PANEL =
  "border border-[rgba(241,220,196,0.12)] bg-[#FFF7E9]/8 text-[#FFF8EE] backdrop-blur-md";
const GLASS_INPUT =
  "border-[rgba(241,220,196,0.16)] bg-[#080705]/35 text-[#FFF8EE] placeholder:text-[#C9B7A0]/55 focus-visible:ring-[#C8773E]/35";
const GLASS_TABLE_HEAD = "bg-[#2E2117]/92 text-[#E9C7A4]";
const GLASS_BUTTON =
  "border-[rgba(241,220,196,0.18)] bg-[#FFF7E9]/8 text-[#F6E8D3] hover:bg-[#FFF7E9]/14 hover:text-white";
const DARK_TEXT = "text-[#FFF8EE]";
const MUTED_TEXT = "text-[#C9B7A0]";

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

function formatHours(hours: number | null | undefined): string {
  return hours == null ? "-" : `${Number(hours).toFixed(1)}h`;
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

function buildMonthOptions(monthKey: string, locale: string) {
  const [year, month] = monthKey.match(/^\d{4}-\d{2}$/)
    ? monthKey.split("-").map(Number)
    : new Date().toISOString().slice(0, 7).split("-").map(Number);
  const anchor = new Date(year, month - 1, 1);
  return Array.from({ length: 18 }, (_, index) => {
    const date = new Date(anchor);
    date.setMonth(anchor.getMonth() + 3 - index);
    const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat(locale, {
      month: "long",
      year: "numeric",
    }).format(date);
    return { value, label };
  });
}

function MonthSelect({
  value,
  locale,
  disabled,
  onChange,
}: {
  value: string;
  locale: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const options = buildMonthOptions(value, locale);
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className="h-9 w-full border-0 bg-transparent px-0 text-sm text-[#FFF8EE] shadow-none focus:ring-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="border-[rgba(241,220,196,0.14)] bg-[#1A130D] text-[#FFF8EE]">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function isoWeekday(dateString: string): number {
  const [year, month, day] = dateString.split("-").map(Number);
  const jsDay = new Date(year, month - 1, day).getDay();
  return jsDay === 0 ? 7 : jsDay;
}

function buildCalendarDays(monthKey: string): CalendarDay[] {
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

function buildWeekDays(weekStart: string): CalendarDay[] {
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

function initialWeekStartForMonth(monthKey: string): string {
  const today = new Date().toISOString().slice(0, 10);
  return startOfIsoWeek(today.startsWith(monthKey) ? today : `${monthKey}-01`);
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

function OwnerScheduleWorkspace({
  branchId,
  branchName,
  monthKey,
  demand,
  employees,
  canManage,
  locale,
  selectMonth,
  onScheduleChanged,
}: {
  branchId: string | null;
  branchName: string | null;
  monthKey: string;
  demand: BranchTeamPayrollData["demand"] | null;
  employees: Array<OrgEmployee & { payroll: BranchTeamEmployeeSummary | null }>;
  canManage: boolean;
  locale: string;
  selectMonth: (monthKey: string) => void;
  onScheduleChanged: () => void;
}) {
  const tPeople = useTranslations("owner.employees.people");
  const tRoles = useTranslations("owner.employees.roles");
  const effectiveMonthKey = monthKey || new Date().toISOString().slice(0, 7);
  const calendarDays = buildCalendarDays(effectiveMonthKey);
  const firstWeekdayOffset = calendarDays[0]?.weekday
    ? calendarDays[0].weekday - 1
    : 0;
  const calendarCells = [
    ...Array.from({ length: firstWeekdayOffset }, () => null),
    ...calendarDays,
  ];
  const [scheduleMode, setScheduleMode] = useState<ScheduleDisplayMode>("week");
  const firstMonthWeekStart = startOfIsoWeek(
    calendarDays[0]?.date ?? `${effectiveMonthKey}-01`,
  );
  const lastMonthWeekStart = startOfIsoWeek(
    calendarDays[calendarDays.length - 1]?.date ?? `${effectiveMonthKey}-01`,
  );
  const [selectedWeekStart, setSelectedWeekStart] = useState(() =>
    initialWeekStartForMonth(effectiveMonthKey),
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [form, setForm] = useState<ScheduleFormState>({
    mode: "add",
    scheduleId: null,
    employeeId: employees[0]?.employee_id ?? "",
    startTime: "10:30",
    endTime: "16:00",
  });
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [deletingScheduleId, setDeletingScheduleId] = useState<string | null>(
    null,
  );
  const selectedWeekDays = buildWeekDays(selectedWeekStart);
  const selectedDay = selectedDate
    ? (selectedWeekDays.find((day) => day.date === selectedDate) ??
      calendarDays.find((day) => day.date === selectedDate) ??
      null)
    : null;
  const selectedWeekday = selectedDay?.weekday ?? 1;
  const selectedDayLabel = selectedDay
    ? new Intl.DateTimeFormat(locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }).format(new Date(`${selectedDay.date}T00:00:00`))
    : "";
  const weekRangeLabel = tPeople("schedule.weekRange", {
    start: formatDate(selectedWeekDays[0]?.date ?? selectedWeekStart, locale),
    end: formatDate(
      selectedWeekDays[selectedWeekDays.length - 1]?.date ?? selectedWeekStart,
      locale,
    ),
  });
  const canGoPreviousWeek = selectedWeekStart > firstMonthWeekStart;
  const canGoNextWeek = selectedWeekStart < lastMonthWeekStart;

  useEffect(() => {
    if (!form.employeeId && employees[0]?.employee_id) {
      setForm((current) => ({
        ...current,
        employeeId: employees[0].employee_id,
      }));
    }
  }, [employees, form.employeeId]);

  useEffect(() => {
    const nextWeekStart = initialWeekStartForMonth(effectiveMonthKey);
    if (
      selectedWeekStart < firstMonthWeekStart ||
      selectedWeekStart > lastMonthWeekStart
    ) {
      setSelectedWeekStart(nextWeekStart);
    }
  }, [
    effectiveMonthKey,
    firstMonthWeekStart,
    lastMonthWeekStart,
    selectedWeekStart,
  ]);

  const shiftsForWeekday = (weekday: number) =>
    employees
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
  const unscheduledEmployees = employees.filter(
    (employee) => !scheduledEmployeeIds.has(employee.employee_id),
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
  const employeeWeekRows = employees.map((employee) => ({
    employee,
    slotsByWeekday: WEEKDAYS.map((weekday) => ({
      weekday,
      slots:
        employee.payroll?.weeklySchedule
          .filter((slot) => slot.weekday === weekday)
          .sort((a, b) => a.startTime.localeCompare(b.startTime)) ?? [],
    })),
  }));

  const resetScheduleForm = () => {
    setForm({
      mode: "add",
      scheduleId: null,
      employeeId: employees[0]?.employee_id ?? "",
      startTime: "10:30",
      endTime: "16:00",
    });
  };

  const startEditingSlot = (
    employeeId: string,
    slot: BranchTeamEmployeeSummary["weeklySchedule"][number],
  ) => {
    setForm({
      mode: "edit",
      scheduleId: slot.id,
      employeeId,
      startTime: normalizeTimeForInput(slot.startTime),
      endTime: normalizeTimeForInput(slot.endTime),
    });
  };

  const saveScheduleSlot = async () => {
    if (
      !branchId ||
      !selectedDay ||
      !form.employeeId ||
      !form.startTime ||
      !form.endTime
    ) {
      toast.error(tPeople("schedule.selectMissing"));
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
      if (!response.ok)
        throw new Error(body.error ?? tPeople("schedule.saveError"));
      toast.success(
        form.mode === "edit"
          ? tPeople("schedule.updateSuccess")
          : tPeople("schedule.addSuccess"),
      );
      resetScheduleForm();
      onScheduleChanged();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : tPeople("schedule.saveError"),
      );
    } finally {
      setSavingSchedule(false);
    }
  };

  const removeScheduleSlot = async (scheduleId: string) => {
    if (!branchId || !window.confirm(tPeople("schedule.confirmRemove"))) return;
    setDeletingScheduleId(scheduleId);
    try {
      const response = await fetch(
        `/api/v1/owner/organization/restaurants/${branchId}/schedules/${scheduleId}`,
        { method: "DELETE" },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(body.error ?? tPeople("schedule.deleteError"));
      toast.success(tPeople("schedule.deleteSuccess"));
      if (form.scheduleId === scheduleId) resetScheduleForm();
      onScheduleChanged();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : tPeople("schedule.deleteError"),
      );
    } finally {
      setDeletingScheduleId(null);
    }
  };

  if (!branchId) {
    return (
      <section className={cn("rounded-[10px] p-6 text-center", GLASS_PANEL)}>
        <CalendarDays className="mx-auto h-7 w-7 text-[#E9A35E]" />
        <h2 className={cn("mt-3 text-lg font-semibold", DARK_TEXT)}>
          {tPeople("schedule.noBranchTitle")}
        </h2>
        <p className={cn("mt-1 text-sm", MUTED_TEXT)}>
          {tPeople("schedule.noBranchBody")}
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
        <div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
              {tPeople("schedule.eyebrow")}
            </p>
            <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
              {tPeople("schedule.title", { branch: branchName ?? "" })}
            </h2>
            <p className={cn("mt-1 text-sm", MUTED_TEXT)}>
              {tPeople("schedule.hint")}
            </p>
          </div>
        </div>
      </section>

      <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
              {tPeople("schedule.demandTitle")}
            </p>
            <p className={cn("mt-1 max-w-2xl text-sm", MUTED_TEXT)}>
              {tPeople("schedule.demandHint")}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div
              className={cn(
                "flex h-9 min-w-[148px] items-center gap-2 rounded-[8px] px-3",
                GLASS_SUB_PANEL,
              )}
            >
              <CalendarDays className="h-4 w-4 text-[#E9A35E]" />
              <MonthSelect
                value={effectiveMonthKey}
                locale={locale}
                onChange={selectMonth}
              />
            </div>
            {scheduleMode === "week" ? (
              <div className="flex h-9 items-center overflow-hidden rounded-[8px] border border-[rgba(241,220,196,0.14)] bg-[#080705]/28">
                <button
                  type="button"
                  className="flex h-9 w-9 items-center justify-center text-[#E9C7A4] transition-colors hover:bg-[#FFF7E9]/8 disabled:cursor-not-allowed disabled:opacity-35"
                  onClick={() =>
                    setSelectedWeekStart(addDays(selectedWeekStart, -7))
                  }
                  disabled={!canGoPreviousWeek}
                  aria-label={tPeople("schedule.previousWeek")}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[128px] px-3 text-center text-xs font-semibold text-[#FFF8EE]">
                  {weekRangeLabel}
                </span>
                <button
                  type="button"
                  className="flex h-9 w-9 items-center justify-center text-[#E9C7A4] transition-colors hover:bg-[#FFF7E9]/8 disabled:cursor-not-allowed disabled:opacity-35"
                  onClick={() =>
                    setSelectedWeekStart(addDays(selectedWeekStart, 7))
                  }
                  disabled={!canGoNextWeek}
                  aria-label={tPeople("schedule.nextWeek")}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : null}
            <div className="grid grid-cols-2 overflow-hidden rounded-[8px] border border-[rgba(241,220,196,0.14)] bg-[#080705]/28 p-1">
              {(["week", "month"] as ScheduleDisplayMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={cn(
                    "h-8 rounded-[6px] px-3 text-xs font-semibold transition-colors",
                    scheduleMode === mode
                      ? "bg-[#C8773E] text-white"
                      : "text-[#C9B7A0] hover:bg-[#FFF7E9]/8 hover:text-[#FFF8EE]",
                  )}
                  onClick={() => setScheduleMode(mode)}
                >
                  {tPeople(
                    `schedule.${mode === "week" ? "weekView" : "monthView"}`,
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4">
          {demand?.totalOrders ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-[46px_repeat(7,minmax(0,1fr))] gap-1 text-[9px] text-[#C9B7A0] sm:grid-cols-[64px_repeat(7,minmax(0,1fr))]">
                <span />
                {WEEKDAYS.map((weekday) => (
                  <span key={weekday} className="text-center">
                    <span className="block font-semibold text-[#F6E8D3]">
                      {tPeople.raw("schedule.weekdaysShort")[weekday - 1]}
                    </span>
                  </span>
                ))}
              </div>
              {DEMAND_HOURS.map((hour) => (
                <div
                  key={hour}
                  className="grid grid-cols-[46px_repeat(7,minmax(0,1fr))] items-center gap-1 sm:grid-cols-[64px_repeat(7,minmax(0,1fr))]"
                >
                  <span className="text-[10px] font-semibold tabular-nums text-[#F6E8D3]">
                    {hour}:00
                  </span>
                  {WEEKDAYS.map((weekday) => {
                    const entry = demandHour(demand, weekday, hour);
                    const intensity = entry?.intensity ?? 0;
                    return (
                      <span
                        key={`${weekday}-${hour}`}
                        className="h-5 rounded-[4px] border border-[rgba(241,220,196,0.07)]"
                        title={`${entry?.orderCount ?? 0} ${tPeople("schedule.orders")}`}
                        style={{
                          backgroundColor:
                            intensity > 0
                              ? `rgba(200, 119, 62, ${0.16 + intensity * 0.7})`
                              : "rgba(255, 247, 233, 0.06)",
                        }}
                      />
                    );
                  })}
                </div>
              ))}
              <p className={cn("pt-2 text-xs", MUTED_TEXT)}>
                {tPeople("schedule.demandSource", {
                  count: demand.totalOrders,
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
              {tPeople("schedule.noDemandHistory")}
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
            <div className="grid grid-cols-[180px_repeat(7,minmax(0,1fr))] border-b border-[rgba(241,220,196,0.1)] bg-[#2E2117]/72">
              <div className="px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#C9B7A0]">
                {tPeople("directory.staff")}
              </div>
              {selectedWeekDays.map((day) => {
                const summary = weekdaySummaries[day.weekday - 1];
                return (
                  <button
                    key={day.date}
                    type="button"
                    className="border-l border-[rgba(241,220,196,0.08)] px-3 py-2 text-left transition-colors hover:bg-[#FFF7E9]/8"
                    onClick={() => {
                      setSelectedDate(day.date);
                      resetScheduleForm();
                    }}
                  >
                    <p className="text-sm font-semibold text-[#FFF8EE]">
                      {tPeople.raw("schedule.weekdaysShort")[day.weekday - 1]}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-[#F6E8D3]">
                      {formatDate(day.date, locale)}
                    </p>
                    <p className={cn("mt-0.5 text-[11px]", MUTED_TEXT)}>
                      {tPeople("schedule.daySummary", {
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
                className="grid grid-cols-[180px_repeat(7,minmax(0,1fr))] border-b border-[rgba(241,220,196,0.08)] last:border-b-0"
              >
                <div className="px-3 py-3">
                  <p className="truncate text-sm font-semibold text-[#FFF8EE]">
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
                      className="min-h-[64px] border-l border-[rgba(241,220,196,0.08)] px-2 py-2 text-left transition-colors hover:bg-[#FFF7E9]/8"
                      onClick={() => {
                        setSelectedDate(targetDay.date);
                        resetScheduleForm();
                      }}
                    >
                      {slots.length > 0 ? (
                        <div className="space-y-1">
                          {slots.map((slot) => (
                            <p
                              key={slot.id}
                              className="truncate rounded-[6px] bg-[#FFF7E9]/9 px-2 py-1 text-[11px] font-semibold text-[#F6E8D3]"
                            >
                              {shiftLabel(slot)}
                            </p>
                          ))}
                        </div>
                      ) : (
                        <span className={cn("text-[11px]", MUTED_TEXT)}>
                          {tPeople("schedule.off")}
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
                    "rounded-[10px] p-3 text-left transition-colors hover:bg-[#22170F]",
                    GLASS_PANEL,
                  )}
                  onClick={() => {
                    const targetDay = selectedWeekDays[weekday - 1];
                    setSelectedDate(targetDay.date);
                    resetScheduleForm();
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className={cn("text-base font-semibold", DARK_TEXT)}>
                        {tPeople.raw("schedule.weekdaysLong")[weekday - 1]}
                      </p>
                      <p className="mt-1 text-xs font-semibold tabular-nums text-[#F6E8D3]">
                        {formatDate(
                          selectedWeekDays[weekday - 1]?.date ??
                            selectedWeekStart,
                          locale,
                        )}
                      </p>
                      <p className={cn("mt-1 text-xs", MUTED_TEXT)}>
                        {tPeople("schedule.daySummary", {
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
                          className="rounded-[6px] bg-[#FFF7E9]/9 px-2 py-1 text-[10px] text-[#E9C7A4]"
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
                          className="flex items-center justify-between gap-2 rounded-[8px] bg-[#080705]/28 px-3 py-2"
                        >
                          <p className="min-w-0 truncate text-sm font-semibold text-[#FFF8EE]">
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
                        {tPeople("schedule.emptyDay")}
                      </p>
                    )}
                  </div>
                </button>
              ),
            )}
          </div>
        </section>
      ) : (
        <section className={cn("overflow-hidden rounded-[10px]", GLASS_PANEL)}>
          <div className="hidden grid-cols-7 border-b border-[rgba(241,220,196,0.12)] bg-[#2E2117]/92 lg:grid">
            {WEEKDAYS.map((weekday) => (
              <div
                key={weekday}
                className="px-2 py-2 text-center text-xs font-semibold text-[#E9C7A4]"
              >
                {tPeople.raw("schedule.weekdaysShort")[weekday - 1]}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7">
            {calendarCells.map((day, index) => {
              if (!day) {
                return (
                  <div
                    key={`empty-${index}`}
                    className="hidden min-h-[92px] border-b border-r border-[rgba(241,220,196,0.08)] bg-[#080705]/24 lg:block"
                  />
                );
              }
              const shifts = shiftsForWeekday(day.weekday);
              const counts = roleCountsForShifts(shifts);
              const scheduledCount = new Set(
                shifts.map(({ employee }) => employee.employee_id),
              ).size;
              return (
                <button
                  key={day.date}
                  type="button"
                  className={cn(
                    "min-h-[86px] border-b border-r border-[rgba(241,220,196,0.08)] p-3 text-left transition-colors hover:bg-[#FFF7E9]/10 lg:min-h-[112px]",
                    day.isToday ? "bg-[#AB6E3C]/12" : "bg-[#080705]/16",
                    selectedDate === day.date
                      ? "ring-2 ring-inset ring-[#C8773E]/70"
                      : "",
                  )}
                  onClick={() => {
                    setSelectedDate(day.date);
                    resetScheduleForm();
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
                    {tPeople("schedule.daySummary", {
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
                        className="rounded-[5px] bg-[#FFF7E9]/8 px-1.5 py-0.5 text-[10px] text-[#E9C7A4]"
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

      <Dialog
        open={Boolean(selectedDay)}
        onOpenChange={(open) => {
          if (!open) setSelectedDate(null);
        }}
      >
        <DialogContent
          className={cn(
            "max-h-[90vh] max-w-5xl overflow-y-auto rounded-[10px]",
            GLASS_PANEL,
          )}
        >
          <DialogHeader>
            <DialogTitle className={DARK_TEXT}>{selectedDayLabel}</DialogTitle>
            <DialogDescription className={MUTED_TEXT}>
              {tPeople("schedule.modalDescription", {
                weekday: tPeople.raw("schedule.weekdaysLong")[
                  selectedWeekday - 1
                ],
                branch: branchName ?? "",
              })}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-3">
              <section className={cn("rounded-[10px] p-4", GLASS_SUB_PANEL)}>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className={cn("text-xs", MUTED_TEXT)}>
                      {tPeople("schedule.scheduledStaff")}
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
                  <div>
                    <p className={cn("text-xs", MUTED_TEXT)}>
                      {tPeople("schedule.shiftRows")}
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
                <div className="mt-4 flex flex-wrap gap-2">
                  {JOB_TITLES.map((jobTitle) => (
                    <span
                      key={jobTitle}
                      className="rounded-[7px] bg-[#080705]/30 px-2.5 py-1.5 text-xs text-[#E9C7A4]"
                    >
                      {tRoles(jobTitle)} {roleCounts[jobTitle] ?? 0}
                    </span>
                  ))}
                </div>
              </section>

              {canManage ? (
                <section className={cn("rounded-[10px] p-4", GLASS_SUB_PANEL)}>
                  <div className="flex items-center gap-2">
                    <CalendarPlus className="h-4 w-4 text-[#E9A35E]" />
                    <h3 className={cn("text-sm font-semibold", DARK_TEXT)}>
                      {form.mode === "edit"
                        ? tPeople("schedule.editShift")
                        : tPeople("schedule.addShift")}
                    </h3>
                  </div>
                  <div className="mt-3 grid gap-3">
                    <div className="space-y-1.5">
                      <Label className={MUTED_TEXT}>
                        {tPeople("schedule.staff")}
                      </Label>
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
                        <SelectContent className="border-[rgba(241,220,196,0.14)] bg-[#1A130D] text-[#FFF8EE]">
                          {employees.map((employee) => (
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
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1.5">
                        <Label className={MUTED_TEXT}>
                          {tPeople("schedule.start")}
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
                          {tPeople("schedule.end")}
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
                          {tPeople("common.cancel")}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        className="h-10 flex-1 rounded-[8px] bg-[#AB6E3C] text-white hover:bg-[#8A4E24]"
                        onClick={() => void saveScheduleSlot()}
                        disabled={savingSchedule || employees.length === 0}
                      >
                        {savingSchedule ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : null}
                        {form.mode === "edit"
                          ? tPeople("common.update")
                          : tPeople("common.add")}
                      </Button>
                    </div>
                  </div>
                </section>
              ) : null}
            </div>

            <section className={cn("rounded-[10px] p-4", GLASS_SUB_PANEL)}>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#E9A35E]" />
                <h3 className={cn("text-sm font-semibold", DARK_TEXT)}>
                  {tPeople("schedule.allStaff")}
                </h3>
              </div>
              <div className="mt-3 max-h-[460px] space-y-2 overflow-y-auto pr-1">
                {employees.map((employee) => {
                  const slots =
                    employee.payroll?.weeklySchedule.filter(
                      (slot) => slot.weekday === selectedWeekday,
                    ) ?? [];
                  return (
                    <div
                      key={employee.employee_id}
                      className={cn("rounded-[8px] p-3", GLASS_SUB_PANEL)}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className={cn("text-sm font-semibold", DARK_TEXT)}>
                            {employee.name}
                          </p>
                          <p className={cn("text-xs", MUTED_TEXT)}>
                            {tRoles(employee.job_title as JobTitle)}
                          </p>
                        </div>
                        <Badge className="rounded-[6px] bg-[#FFF7E9]/10 text-[#E9C7A4] hover:bg-[#FFF7E9]/10">
                          {slots.length > 0
                            ? tPeople("schedule.scheduled")
                            : tPeople("schedule.available")}
                        </Badge>
                      </div>
                      <div className="mt-2 space-y-1">
                        {slots.length > 0 ? (
                          slots.map((slot) => (
                            <div
                              key={slot.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-[7px] bg-[#080705]/32 px-2 py-1.5 text-xs"
                            >
                              <span className="font-medium tabular-nums text-[#FFF8EE]">
                                {slot.startTime.slice(0, 5)}-
                                {slot.endTime.slice(0, 5)}
                                <span className={cn("ml-2", MUTED_TEXT)}>
                                  {formatHours(slot.hours)}
                                </span>
                              </span>
                              {canManage ? (
                                <span className="flex gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 rounded-[6px] px-2 text-[#E9A35E] hover:bg-[#FFF7E9]/8 hover:text-[#FFF8EE]"
                                    onClick={() =>
                                      startEditingSlot(
                                        employee.employee_id,
                                        slot,
                                      )
                                    }
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    {tPeople("common.edit")}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 rounded-[6px] px-2 text-red-300 hover:bg-red-500/12 hover:text-red-100"
                                    disabled={deletingScheduleId === slot.id}
                                    onClick={() =>
                                      void removeScheduleSlot(slot.id)
                                    }
                                  >
                                    {deletingScheduleId === slot.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="h-3.5 w-3.5" />
                                    )}
                                    {tPeople("common.remove")}
                                  </Button>
                                </span>
                              ) : null}
                            </div>
                          ))
                        ) : (
                          <p className={cn("text-xs", MUTED_TEXT)}>
                            {tPeople("schedule.availableNote")}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {unscheduledEmployees.length > 0 ? (
                <p className={cn("mt-3 text-xs", MUTED_TEXT)}>
                  {tPeople("schedule.availableCount", {
                    count: unscheduledEmployees.length,
                  })}
                </p>
              ) : null}
            </section>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ControlPeopleClient({
  members: initialMembers,
  pendingInvites: initialInvites,
  branches,
  employees,
  selectedBranchId,
  selectedTeamPayroll,
  salaryPayments,
  dailyDate,
  currency,
  canManage,
  canViewEmployees,
  canCloseSalary: canCloseSalaryPermission,
}: ControlPeopleClientProps) {
  const appLocale = useLocale();
  const tPeople = useTranslations("owner.employees.people");
  const tRoles = useTranslations("owner.employees.roles");
  const router = useRouter();
  const [members, setMembers] = useState(initialMembers);
  const [pendingInvites, setPendingInvites] = useState(initialInvites);
  const [refreshing, setRefreshing] = useState(false);
  const [showInvitePanel, setShowInvitePanel] = useState(false);
  const [addEmployeeOpen, setAddEmployeeOpen] = useState(false);
  const [salaryPaymentOpen, setSalaryPaymentOpen] = useState(false);
  const [payingSalary, setPayingSalary] = useState(false);
  const [salaryPaymentEmployeeId, setSalaryPaymentEmployeeId] = useState<
    string | null
  >(null);
  const [salaryPaymentEmployeeDetail, setSalaryPaymentEmployeeDetail] =
    useState<OrgEmployee | null>(null);
  const [
    loadingSalaryPaymentEmployeeDetail,
    setLoadingSalaryPaymentEmployeeDetail,
  ] = useState(false);
  const [salaryPaymentForm, setSalaryPaymentForm] = useState({
    bonus_amount: "0",
    comment: "",
  });
  const [searchTerm, setSearchTerm] = useState("");
  const [workspaceView, setWorkspaceView] =
    useState<PeopleWorkspaceView>("directory");
  const [addingEmployee, setAddingEmployee] = useState(false);
  const [addForm, setAddForm] = useState({
    name: "",
    email: "",
    job_title: "server" as JobTitle,
    restaurant_id: selectedBranchId ?? branches[0]?.id ?? "",
  });

  const pendingCount = pendingInvites.filter(
    (invite) => invite.is_active && !invite.accepted_at,
  ).length;
  const selectedBranch =
    branches.find((branch) => branch.id === selectedBranchId) ?? null;
  const payrollCurrency =
    selectedTeamPayroll?.rolePayRates.find((rate) => rate.currency)?.currency ??
    currency;
  const selectedEmployees = useMemo(() => {
    const normalized = searchTerm.trim().toLowerCase();
    const roster = employees.filter((employee) => {
      if (selectedBranch && employee.restaurant_id !== selectedBranch.id) {
        return false;
      }
      if (!normalized) return true;
      return (
        employee.name.toLowerCase().includes(normalized) ||
        employee.email.toLowerCase().includes(normalized) ||
        employee.job_title.toLowerCase().includes(normalized) ||
        employee.restaurant_name.toLowerCase().includes(normalized)
      );
    });
    return roster;
  }, [employees, searchTerm, selectedBranch]);
  const canCloseSalary =
    canCloseSalaryPermission &&
    Boolean(selectedBranch && selectedTeamPayroll) &&
    selectedTeamPayroll?.totals.estimatedPayroll != null &&
    selectedTeamPayroll.totals.missingRateRoles.length === 0;
  const closeSalaryDisabledReason = !selectedTeamPayroll
    ? tPeople("payroll.selectBranchFirst")
    : !canCloseSalaryPermission
      ? tPeople("payroll.permissionNeeded")
      : selectedTeamPayroll.totals.missingRateRoles.length > 0
        ? tPeople("payroll.setRatesFirst", {
            roles: selectedTeamPayroll.totals.missingRateRoles
              .map((role) => tRoles(role as JobTitle))
              .join(", "),
          })
        : selectedTeamPayroll.totals.estimatedPayroll == null
          ? tPeople("payroll.approveHoursFirst")
          : null;
  const payrollByEmployeeId = useMemo(() => {
    return new Map(
      (selectedTeamPayroll?.employees ?? []).map((employee) => [
        employee.employeeId,
        employee,
      ]),
    );
  }, [selectedTeamPayroll]);
  const selectedBranchEmployees = useMemo(() => {
    if (!selectedBranch) return [];
    return employees
      .filter((employee) => employee.restaurant_id === selectedBranch.id)
      .map((employee) => ({
        ...employee,
        payroll: payrollByEmployeeId.get(employee.employee_id) ?? null,
      }));
  }, [employees, payrollByEmployeeId, selectedBranch]);
  const salaryPaymentByEmployeeId = useMemo(() => {
    return new Map(
      salaryPayments.map((payment) => [payment.employee_id, payment]),
    );
  }, [salaryPayments]);
  const salaryPaymentEmployee =
    selectedBranchEmployees.find(
      (employee) => employee.employee_id === salaryPaymentEmployeeId,
    ) ?? null;
  const salaryPaymentPrivateProfile =
    salaryPaymentEmployeeDetail?.employee_id === salaryPaymentEmployeeId
      ? salaryPaymentEmployeeDetail.private_profile
      : salaryPaymentEmployee?.private_profile;
  const salaryPaymentPayroll = salaryPaymentEmployee?.payroll ?? null;
  const existingSalaryPayment = salaryPaymentEmployeeId
    ? (salaryPaymentByEmployeeId.get(salaryPaymentEmployeeId) ?? null)
    : null;
  const salaryPaymentBonus = Math.max(
    0,
    Number(salaryPaymentForm.bonus_amount || 0) || 0,
  );
  const salaryPaymentBaseSalary =
    existingSalaryPayment?.base_salary ??
    salaryPaymentPayroll?.estimatedPayroll ??
    0;
  const salaryPaymentRate =
    existingSalaryPayment?.hourly_rate ??
    (salaryPaymentPayroll && selectedTeamPayroll
      ? (selectedTeamPayroll.rolePayRates.find(
          (rate) => rate.jobTitle === salaryPaymentPayroll.jobTitle,
        )?.hourlyRate ?? null)
      : null);
  const salaryPaymentTotal =
    existingSalaryPayment?.salary_total ??
    salaryPaymentBaseSalary + salaryPaymentBonus;

  useEffect(() => {
    setAddForm((current) => ({
      ...current,
      restaurant_id:
        current.restaurant_id || selectedBranchId || branches[0]?.id || "",
    }));
  }, [branches, selectedBranchId]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const [membersResponse, invitesResponse] = await Promise.all([
        fetch("/api/v1/owner/organization/members"),
        fetch("/api/v1/owner/organization/invites"),
      ]);
      if (membersResponse.ok) {
        setMembers((await membersResponse.json()).members ?? []);
      }
      if (invitesResponse.ok) {
        setPendingInvites((await invitesResponse.json()).invites ?? []);
      }
      router.refresh();
    } finally {
      setRefreshing(false);
    }
  };

  const selectBranch = (branchId: string) => {
    const params = new URLSearchParams();
    params.set("branch", branchId);
    if (selectedTeamPayroll?.monthKey) {
      params.set("month", selectedTeamPayroll.monthKey);
    }
    router.push(`/${appLocale}/control/people?${params.toString()}`, {
      scroll: false,
    });
  };

  const selectMonth = (monthKey: string) => {
    if (!selectedBranch) return;
    const params = new URLSearchParams();
    params.set("branch", selectedBranch.id);
    params.set("month", monthKey);
    router.push(`/${appLocale}/control/people?${params.toString()}`, {
      scroll: false,
    });
  };

  const handleAddEmployee = async () => {
    if (!addForm.restaurant_id) return;
    if (!addForm.name.trim() || !addForm.email.trim()) {
      toast.error(tPeople("add.missing"));
      return;
    }

    setAddingEmployee(true);
    try {
      const response = await fetch("/api/v1/owner/organization/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurant_id: addForm.restaurant_id,
          name: addForm.name.trim(),
          email: addForm.email.trim(),
          job_title: addForm.job_title,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? tPeople("add.error"));
      }
      toast.success(body.message ?? tPeople("add.success"));
      setAddEmployeeOpen(false);
      setAddForm((current) => ({
        name: "",
        email: "",
        job_title: "server",
        restaurant_id: current.restaurant_id,
      }));
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : tPeople("add.error"),
      );
    } finally {
      setAddingEmployee(false);
    }
  };

  const fetchSalaryPaymentEmployeeDetail = async (employeeId: string) => {
    setLoadingSalaryPaymentEmployeeDetail(true);
    try {
      const response = await fetch(
        `/api/v1/owner/organization/employees/${employeeId}`,
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? tPeople("detail.loadError"));
      }
      setSalaryPaymentEmployeeDetail((body.employee as OrgEmployee) ?? null);
    } catch (error) {
      setSalaryPaymentEmployeeDetail(null);
      toast.error(
        error instanceof Error ? error.message : tPeople("detail.loadError"),
      );
    } finally {
      setLoadingSalaryPaymentEmployeeDetail(false);
    }
  };

  const openSalaryPayment = (employeeId: string) => {
    const payment = salaryPaymentByEmployeeId.get(employeeId);
    setSalaryPaymentEmployeeId(employeeId);
    setSalaryPaymentEmployeeDetail(null);
    setSalaryPaymentForm({
      bonus_amount: String(payment?.bonus_amount ?? 0),
      comment: payment?.comment ?? "",
    });
    setSalaryPaymentOpen(true);
    void fetchSalaryPaymentEmployeeDetail(employeeId);
  };

  const handlePayEmployeeSalary = async () => {
    if (!selectedBranch || !selectedTeamPayroll || !salaryPaymentEmployee)
      return;
    setPayingSalary(true);
    try {
      const response = await fetch(
        `/api/v1/owner/organization/restaurants/${selectedBranch.id}/salary-payments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            employee_id: salaryPaymentEmployee.employee_id,
            month_key: selectedTeamPayroll.monthKey,
            bonus_amount: Number(salaryPaymentForm.bonus_amount || 0),
            comment: salaryPaymentForm.comment.trim() || undefined,
          }),
        },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? tPeople("payroll.error"));
      }
      toast.success(tPeople("payroll.success"));
      setSalaryPaymentOpen(false);
      setSalaryPaymentEmployeeId(null);
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : tPeople("payroll.error"),
      );
    } finally {
      setPayingSalary(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="rounded-[10px] bg-[#2E2117] p-5 text-[#FFF8EE] shadow-xl shadow-[#8A4E24]/15">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
              {tPeople("header.eyebrow")}
            </p>
            <h1 className="mt-2 text-2xl font-semibold leading-tight">
              {tPeople("header.title")}
            </h1>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-[8px] bg-white/10 px-3 py-2">
              <p className="text-[#E9D5BD]">{tPeople("header.staff")}</p>
              <p className="mt-1 text-lg font-semibold text-white">
                {employees.length}
              </p>
            </div>
            <div className="rounded-[8px] bg-white/10 px-3 py-2">
              <p className="text-[#E9D5BD]">{tPeople("header.access")}</p>
              <p className="mt-1 text-lg font-semibold text-white">
                {members.length}
              </p>
            </div>
            <div className="rounded-[8px] bg-white/10 px-3 py-2">
              <p className="text-[#E9D5BD]">{tPeople("header.invites")}</p>
              <p className="mt-1 text-lg font-semibold text-white">
                {pendingCount}
              </p>
            </div>
          </div>
        </div>
      </header>

      <section className={cn("rounded-[10px] p-3", GLASS_PANEL)}>
        <div className="grid gap-3 lg:grid-cols-[220px_1fr]">
          <Select
            value={selectedBranch?.id ?? ""}
            onValueChange={selectBranch}
            disabled={branches.length === 0}
          >
            <SelectTrigger className={cn("h-11 rounded-[8px]", GLASS_INPUT)}>
              <SelectValue placeholder={tPeople("common.branch")} />
            </SelectTrigger>
            <SelectContent className="border-[rgba(241,220,196,0.14)] bg-[#1A130D] text-[#FFF8EE]">
              {branches.map((branch) => (
                <SelectItem key={branch.id} value={branch.id}>
                  {branch.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="grid gap-2 sm:grid-cols-5">
            {[
              ["directory", tPeople("views.directory"), Users],
              ["schedule", tPeople("views.schedule"), CalendarDays],
              ["attendance", tPeople("views.attendance"), CheckCircle2],
              ["payroll", tPeople("views.payroll"), WalletCards],
              ["access", tPeople("views.access"), ShieldCheck],
            ].map(([value, label, Icon]) => (
              <Button
                key={value as string}
                type="button"
                variant="outline"
                className={cn(
                  "h-11 rounded-[8px]",
                  workspaceView === value
                    ? "border-[#C8773E]/70 bg-[#AB6E3C] dark:bg-[#AB6E3C] dark:hover:bg-[#8A4E24] text-white hover:bg-[#8A4E24] hover:text-white"
                    : GLASS_BUTTON,
                )}
                onClick={() => setWorkspaceView(value as PeopleWorkspaceView)}
              >
                <Icon className="h-4 w-4" />
                {label as string}
              </Button>
            ))}
          </div>
        </div>
      </section>

      <div
        className={cn(
          "grid gap-5",
          workspaceView === "directory" ? "xl:grid-cols-1" : "xl:grid-cols-1",
        )}
      >
        <main className="space-y-4">
          {workspaceView === "directory" ? (
            <section
              className={cn("overflow-hidden rounded-[10px]", GLASS_PANEL)}
            >
              <div className="border-b border-[rgba(241,220,196,0.12)] bg-[#FFF7E9]/8 p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
                      {tPeople("directory.eyebrow")}
                    </p>
                    <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
                      {tPeople("directory.title")}
                    </h2>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="h-10 rounded-[8px] bg-[#AB6E3C] text-white hover:bg-[#8A4E24]"
                      onClick={() => setAddEmployeeOpen(true)}
                      disabled={!canManage || branches.length === 0}
                    >
                      <Plus className="h-4 w-4" />
                      {tPeople("directory.add")}
                    </Button>
                  </div>
                </div>
              </div>

              <div className="p-4">
                {selectedTeamPayroll ? (
                  <div className="mb-4 grid gap-2 sm:grid-cols-4">
                    <div
                      className={cn("rounded-[8px] px-3 py-3", GLASS_SUB_PANEL)}
                    >
                      <p className={cn("text-[11px]", MUTED_TEXT)}>
                        {tPeople("directory.payroll")}
                      </p>
                      <p
                        className={cn(
                          "mt-1 truncate text-sm font-semibold tabular-nums",
                          DARK_TEXT,
                        )}
                      >
                        {selectedTeamPayroll.totals.estimatedPayroll != null
                          ? formatMoney(
                              selectedTeamPayroll.totals.estimatedPayroll,
                              payrollCurrency,
                              appLocale,
                            )
                          : tPeople("common.needsRates")}
                      </p>
                    </div>
                    <div
                      className={cn("rounded-[8px] px-3 py-3", GLASS_SUB_PANEL)}
                    >
                      <p className={cn("text-[11px]", MUTED_TEXT)}>
                        {tPeople("directory.approved")}
                      </p>
                      <p
                        className={cn(
                          "mt-1 text-sm font-semibold tabular-nums",
                          DARK_TEXT,
                        )}
                      >
                        {selectedTeamPayroll.totals.approvedHours.toFixed(1)}h
                      </p>
                    </div>
                    <div
                      className={cn("rounded-[8px] px-3 py-3", GLASS_SUB_PANEL)}
                    >
                      <p className={cn("text-[11px]", MUTED_TEXT)}>
                        {tPeople("directory.pending")}
                      </p>
                      <p
                        className={cn(
                          "mt-1 text-sm font-semibold tabular-nums",
                          DARK_TEXT,
                        )}
                      >
                        {selectedTeamPayroll.totals.pendingHours.toFixed(1)}h
                      </p>
                    </div>
                    <div
                      className={cn("rounded-[8px] px-3 py-3", GLASS_SUB_PANEL)}
                    >
                      <p className={cn("text-[11px]", MUTED_TEXT)}>
                        {tPeople("directory.branch")}
                      </p>
                      <p
                        className={cn(
                          "mt-1 truncate text-sm font-semibold",
                          DARK_TEXT,
                        )}
                      >
                        {selectedBranch?.name ?? tPeople("common.noBranch")}
                      </p>
                    </div>
                  </div>
                ) : null}
                {closeSalaryDisabledReason ? (
                  <div className="mb-4 flex items-start gap-2 rounded-[8px] bg-[#F2B36F]/14 px-3 py-2 text-xs text-[#F4D0A2]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {closeSalaryDisabledReason}
                  </div>
                ) : null}

                <div className="grid gap-2 lg:grid-cols-[minmax(260px,1fr)_170px]">
                  <div
                    className={cn(
                      "flex min-h-10 items-center gap-2 rounded-[8px] px-3",
                      GLASS_SUB_PANEL,
                    )}
                  >
                    <Search className="h-4 w-4 text-[#9A785A]" />
                    <Input
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      className="h-9 border-0 bg-transparent px-0 text-[#FFF8EE] shadow-none placeholder:text-[#C9B7A0]/55 focus-visible:ring-0"
                      placeholder={tPeople("directory.search")}
                    />
                  </div>
                  <div
                    className={cn(
                      "flex h-10 items-center gap-2 rounded-[8px] px-3",
                      GLASS_SUB_PANEL,
                    )}
                  >
                    <CalendarDays className="h-4 w-4 text-[#A95F2F]" />
                    <MonthSelect
                      value={
                        selectedTeamPayroll?.monthKey ??
                        new Date().toISOString().slice(0, 7)
                      }
                      locale={appLocale}
                      onChange={selectMonth}
                      disabled={!selectedBranch}
                    />
                  </div>
                </div>

                <div className="mt-4 overflow-x-auto rounded-[8px] border border-[rgba(241,220,196,0.14)] bg-[#080705]/22">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead
                          className={cn("min-w-[220px]", GLASS_TABLE_HEAD)}
                        >
                          {tPeople("directory.staff")}
                        </TableHead>
                        <TableHead className={GLASS_TABLE_HEAD}>
                          {tPeople("directory.role")}
                        </TableHead>
                        <TableHead className={GLASS_TABLE_HEAD}>
                          {tPeople("directory.status")}
                        </TableHead>
                        <TableHead
                          className={cn(GLASS_TABLE_HEAD, "text-right")}
                        >
                          {tPeople("directory.action")}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {canViewEmployees && selectedEmployees.length > 0 ? (
                        selectedEmployees.map((employee) => (
                          <TableRow
                            key={employee.employee_id}
                            className="border-[rgba(241,220,196,0.08)] hover:bg-[#FFF7E9]/6"
                          >
                            <TableCell className="py-3">
                              <div>
                                <p className={cn("font-semibold", DARK_TEXT)}>
                                  {employee.name}
                                </p>
                              </div>
                            </TableCell>
                            <TableCell
                              className={cn("py-3 text-sm", MUTED_TEXT)}
                            >
                              {tRoles(employee.job_title as JobTitle)}
                            </TableCell>
                            <TableCell className="py-3">
                              <Badge
                                className={cn(
                                  "rounded-[6px]",
                                  employee.is_active
                                    ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-100"
                                    : "bg-stone-200 text-stone-700 hover:bg-stone-200",
                                )}
                              >
                                {employee.is_active
                                  ? tPeople("common.active")
                                  : tPeople("common.inactive")}
                              </Badge>
                            </TableCell>
                            <TableCell className="py-3 text-right">
                              <Link
                                href={`/${appLocale}/control/people/${employee.employee_id}?branch=${employee.restaurant_id}&month=${selectedTeamPayroll?.monthKey ?? new Date().toISOString().slice(0, 7)}`}
                                className="inline-flex min-h-9 items-center gap-2 rounded-[8px] px-3 text-sm font-medium text-[#E9A35E] hover:bg-[#FFF7E9]/8 hover:text-[#FFF8EE]"
                              >
                                <Eye className="h-4 w-4" />
                                {tPeople("common.view")}
                              </Link>
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell
                            colSpan={4}
                            className={cn(
                              "py-10 text-center text-sm",
                              MUTED_TEXT,
                            )}
                          >
                            {canViewEmployees
                              ? tPeople("directory.empty")
                              : tPeople("directory.forbidden")}
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </section>
          ) : null}

          {workspaceView === "schedule" ? (
            <OwnerScheduleWorkspace
              branchId={selectedBranch?.id ?? null}
              branchName={selectedBranch?.name ?? null}
              monthKey={selectedTeamPayroll?.monthKey ?? ""}
              demand={selectedTeamPayroll?.demand ?? null}
              employees={selectedBranchEmployees}
              canManage={canManage}
              locale={appLocale}
              selectMonth={selectMonth}
              onScheduleChanged={() => router.refresh()}
            />
          ) : null}

          {workspaceView === "attendance" ? (
            <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
                    {tPeople("attendance.eyebrow")}
                  </p>
                  <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
                    {tPeople("attendance.title")}
                  </h2>
                  <p className={cn("mt-1 text-sm", MUTED_TEXT)}>
                    {selectedBranch
                      ? tPeople("attendance.branchScope", {
                          branch: selectedBranch.name,
                        })
                      : tPeople("attendance.selectBranch")}
                  </p>
                </div>
              </div>
              <DailyAttendanceApprovalPanel
                restaurantId={selectedBranch?.id ?? null}
                initialDate={dailyDate}
                tone="dark"
              />
            </section>
          ) : null}

          {workspaceView === "payroll" ? (
            <section
              className={cn("overflow-hidden rounded-[10px]", GLASS_PANEL)}
            >
              <div className="flex flex-col gap-3 border-b border-[rgba(241,220,196,0.12)] bg-[#FFF7E9]/8 p-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
                    {tPeople("payroll.eyebrow")}
                  </p>
                  <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
                    {tPeople("payroll.title")}
                  </h2>
                  <p className={cn("mt-1 text-sm", MUTED_TEXT)}>
                    {tPeople("payroll.description")}
                  </p>
                </div>
                <div
                  className={cn(
                    "flex h-10 w-full items-center gap-2 rounded-[8px] px-3 sm:w-[180px]",
                    GLASS_SUB_PANEL,
                  )}
                >
                  <CalendarDays className="h-4 w-4 text-[#A95F2F]" />
                  <MonthSelect
                    value={
                      selectedTeamPayroll?.monthKey ??
                      new Date().toISOString().slice(0, 7)
                    }
                    locale={appLocale}
                    onChange={selectMonth}
                    disabled={!selectedBranch}
                  />
                </div>
              </div>
              <div className="p-4">
                {selectedTeamPayroll ? (
                  <>
                    <div className="mb-4 grid gap-2 sm:grid-cols-4">
                      {[
                        [
                          tPeople("payroll.estimated"),
                          selectedTeamPayroll.totals.estimatedPayroll != null
                            ? formatMoney(
                                selectedTeamPayroll.totals.estimatedPayroll,
                                payrollCurrency,
                                appLocale,
                              )
                            : tPeople("common.needsRates"),
                        ],
                        [
                          tPeople("payroll.approved"),
                          `${selectedTeamPayroll.totals.approvedHours.toFixed(1)}h`,
                        ],
                        [
                          tPeople("payroll.pending"),
                          `${selectedTeamPayroll.totals.pendingHours.toFixed(1)}h`,
                        ],
                        [
                          tPeople("payroll.month"),
                          selectedTeamPayroll.monthLabel,
                        ],
                      ].map(([label, value]) => (
                        <div
                          key={label}
                          className={cn(
                            "rounded-[8px] px-3 py-3",
                            GLASS_SUB_PANEL,
                          )}
                        >
                          <p className={cn("text-[11px]", MUTED_TEXT)}>
                            {label}
                          </p>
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
                    {closeSalaryDisabledReason ? (
                      <div className="mb-4 flex items-start gap-2 rounded-[8px] bg-[#F2B36F]/14 px-3 py-2 text-xs text-[#F4D0A2]">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {closeSalaryDisabledReason}
                      </div>
                    ) : null}
                    <div className="overflow-x-auto rounded-[8px] border border-[rgba(241,220,196,0.14)] bg-[#080705]/22">
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            {[
                              tPeople("payroll.staff"),
                              tPeople("payroll.scheduled"),
                              tPeople("payroll.approved"),
                              tPeople("payroll.pending"),
                              tPeople("payroll.salary"),
                              tPeople("payroll.status"),
                              tPeople("payroll.action"),
                            ].map((column, index) => (
                              <TableHead
                                key={column}
                                className={cn(
                                  index === 6 ? "text-right" : "",
                                  GLASS_TABLE_HEAD,
                                )}
                              >
                                {column}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {selectedBranchEmployees.map((employee) => {
                            const payment = salaryPaymentByEmployeeId.get(
                              employee.employee_id,
                            );
                            return (
                              <TableRow
                                key={employee.employee_id}
                                className="border-[rgba(241,220,196,0.08)] hover:bg-[#FFF7E9]/6"
                              >
                                <TableCell
                                  className={cn("py-3 font-medium", DARK_TEXT)}
                                >
                                  {employee.name}
                                </TableCell>
                                <TableCell
                                  className={cn(
                                    "py-3 text-sm tabular-nums",
                                    MUTED_TEXT,
                                  )}
                                >
                                  {formatHours(
                                    employee.payroll?.monthlyScheduledHours,
                                  )}
                                </TableCell>
                                <TableCell
                                  className={cn(
                                    "py-3 text-sm tabular-nums",
                                    MUTED_TEXT,
                                  )}
                                >
                                  {formatHours(employee.payroll?.approvedHours)}
                                </TableCell>
                                <TableCell
                                  className={cn(
                                    "py-3 text-sm tabular-nums",
                                    MUTED_TEXT,
                                  )}
                                >
                                  {formatHours(employee.payroll?.pendingHours)}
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
                                        appLocale,
                                      )
                                    : tPeople("common.rateNeeded")}
                                </TableCell>
                                <TableCell className="py-3">
                                  <Badge
                                    className={cn(
                                      "rounded-[6px]",
                                      payment
                                        ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-100"
                                        : "bg-[#FFF7E9]/12 text-[#F4D0A2] hover:bg-[#FFF7E9]/12",
                                    )}
                                  >
                                    {payment
                                      ? tPeople("payroll.paid")
                                      : tPeople("payroll.unpaid")}
                                  </Badge>
                                </TableCell>
                                <TableCell className="py-3 text-right">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className={cn(
                                      "rounded-[8px]",
                                      GLASS_BUTTON,
                                    )}
                                    onClick={() =>
                                      openSalaryPayment(employee.employee_id)
                                    }
                                    disabled={
                                      !payment &&
                                      (!canCloseSalary ||
                                        employee.payroll?.estimatedPayroll ==
                                          null)
                                    }
                                  >
                                    {payment
                                      ? tPeople("payroll.viewDetail")
                                      : tPeople("payroll.closePayment")}
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                ) : (
                  <p className={cn("py-10 text-center text-sm", MUTED_TEXT)}>
                    {tPeople("payroll.empty")}
                  </p>
                )}
              </div>
            </section>
          ) : null}

          {workspaceView === "access" ? (
            <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
                    {tPeople("access.eyebrow")}
                  </p>
                  <h2 className={cn("mt-1 text-xl font-semibold", DARK_TEXT)}>
                    {tPeople("access.title")}
                  </h2>
                </div>
              </div>
              <MembersPanel
                members={members}
                pendingInvites={pendingInvites}
                branches={branches}
                canManage={canManage}
                onRefresh={handleRefresh}
              />
            </section>
          ) : null}
        </main>
      </div>

      {showInvitePanel ? (
        <section className={cn("rounded-[10px] p-4", GLASS_PANEL)}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className={cn("text-sm font-semibold", DARK_TEXT)}>
              {tPeople("access.manageTitle")}
            </h3>
            <Button
              variant="ghost"
              size="sm"
              className="rounded-[8px] text-[#E9A35E] hover:bg-[#FFF7E9]/8 hover:text-[#FFF8EE]"
              onClick={() => setShowInvitePanel(false)}
            >
              {tPeople("common.close")}
            </Button>
          </div>
          <div className={refreshing ? "pointer-events-none opacity-60" : ""}>
            <MembersPanel
              members={members}
              pendingInvites={pendingInvites}
              branches={branches}
              canManage={canManage}
              onRefresh={handleRefresh}
            />
          </div>
        </section>
      ) : null}

      <Dialog open={addEmployeeOpen} onOpenChange={setAddEmployeeOpen}>
        <DialogContent className={cn("max-w-2xl rounded-[10px]", GLASS_PANEL)}>
          <DialogHeader>
            <DialogTitle className={DARK_TEXT}>
              {tPeople("add.title")}
            </DialogTitle>
            <DialogDescription className={MUTED_TEXT}>
              {tPeople("add.description")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className={MUTED_TEXT}>{tPeople("add.name")}</Label>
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
              <Label className={MUTED_TEXT}>{tPeople("add.email")}</Label>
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
            <div className="space-y-1.5">
              <Label className={MUTED_TEXT}>{tPeople("add.branch")}</Label>
              <Select
                value={addForm.restaurant_id}
                onValueChange={(value) =>
                  setAddForm((current) => ({
                    ...current,
                    restaurant_id: value,
                  }))
                }
              >
                <SelectTrigger className={GLASS_INPUT}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-[rgba(241,220,196,0.14)] bg-[#1A130D] text-[#FFF8EE]">
                  {branches.map((branch) => (
                    <SelectItem key={branch.id} value={branch.id}>
                      {branch.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className={MUTED_TEXT}>{tPeople("add.role")}</Label>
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
                <SelectContent className="border-[rgba(241,220,196,0.14)] bg-[#1A130D] text-[#FFF8EE]">
                  {JOB_TITLES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {tRoles(value)}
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
              onClick={() => setAddEmployeeOpen(false)}
            >
              {tPeople("common.cancel")}
            </Button>
            <Button
              type="button"
              className="bg-[#AB6E3C] text-white hover:bg-[#8A4E24]"
              onClick={handleAddEmployee}
              disabled={addingEmployee}
            >
              {addingEmployee ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {tPeople("add.send")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={salaryPaymentOpen} onOpenChange={setSalaryPaymentOpen}>
        <DialogContent
          className={cn(
            "max-h-[88dvh] w-[min(1120px,calc(100vw-2rem))] overflow-y-auto rounded-[10px] sm:max-w-[1120px]",
            GLASS_PANEL,
          )}
        >
          <DialogHeader>
            <DialogTitle className={DARK_TEXT}>
              {existingSalaryPayment
                ? tPeople("payment.paidSummary")
                : tPeople("payment.title")}
            </DialogTitle>
            <DialogDescription className={MUTED_TEXT}>
              {tPeople("payment.description")}
            </DialogDescription>
          </DialogHeader>
          {selectedTeamPayroll &&
          salaryPaymentEmployee &&
          salaryPaymentPayroll ? (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
              <section className={cn("rounded-[10px] p-4", GLASS_SUB_PANEL)}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9C7A4]">
                      {tPeople("payment.recordsTitle")}
                    </p>
                    <h3 className={cn("mt-1 text-lg font-semibold", DARK_TEXT)}>
                      {salaryPaymentEmployee.name}
                    </h3>
                    <p className={cn("mt-1 text-sm", MUTED_TEXT)}>
                      {selectedTeamPayroll.monthLabel} ·{" "}
                      {tRoles(salaryPaymentEmployee.job_title as JobTitle)}
                    </p>
                  </div>
                  {existingSalaryPayment ? (
                    <Badge className="rounded-[6px] bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                      {tPeople("payroll.paid")}
                    </Badge>
                  ) : null}
                </div>
                <div className="overflow-x-auto rounded-[8px] border border-[rgba(241,220,196,0.12)]">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        {[
                          tPeople("payment.table.date"),
                          tPeople("payment.table.checkIn"),
                          tPeople("payment.table.checkOut"),
                          tPeople("payment.table.hours"),
                          tPeople("payment.table.status"),
                          tPeople("payment.table.notes"),
                        ].map((header) => (
                          <TableHead key={header} className={GLASS_TABLE_HEAD}>
                            {header}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {salaryPaymentPayroll.dailyHours.length > 0 ? (
                        salaryPaymentPayroll.dailyHours.map((record) => (
                          <TableRow
                            key={record.workDate}
                            className="border-[rgba(241,220,196,0.08)] hover:bg-[#FFF7E9]/6"
                          >
                            <TableCell
                              className={cn("py-2 text-sm", DARK_TEXT)}
                            >
                              {formatDate(record.workDate, appLocale)}
                            </TableCell>
                            <TableCell
                              className={cn(
                                "py-2 text-sm tabular-nums",
                                MUTED_TEXT,
                              )}
                            >
                              {formatTime(record.firstCheckIn, appLocale)}
                            </TableCell>
                            <TableCell
                              className={cn(
                                "py-2 text-sm tabular-nums",
                                MUTED_TEXT,
                              )}
                            >
                              {formatTime(record.lastCheckOut, appLocale)}
                            </TableCell>
                            <TableCell
                              className={cn(
                                "py-2 text-sm tabular-nums",
                                MUTED_TEXT,
                              )}
                            >
                              {formatHours(record.totalHours)}
                            </TableCell>
                            <TableCell className="py-2">
                              <Badge
                                className={cn(
                                  "rounded-[6px]",
                                  record.status === "approved"
                                    ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-100"
                                    : record.status === "rejected"
                                      ? "bg-red-100 text-red-800 hover:bg-red-100"
                                      : "bg-amber-100 text-amber-800 hover:bg-amber-100",
                                )}
                              >
                                {tPeople(`payment.status.${record.status}`)}
                              </Badge>
                            </TableCell>
                            <TableCell
                              className={cn(
                                "max-w-[220px] py-2 text-xs",
                                MUTED_TEXT,
                              )}
                            >
                              {record.approvalNotes ||
                                record.exceptionNotes ||
                                "-"}
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell
                            colSpan={6}
                            className={cn(
                              "py-8 text-center text-sm",
                              MUTED_TEXT,
                            )}
                          >
                            {tPeople("payment.noRecords")}
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </section>

              <div className="space-y-4">
                <section className={cn("rounded-[10px] p-4", GLASS_SUB_PANEL)}>
                  <h3 className={cn("text-sm font-semibold", DARK_TEXT)}>
                    {tPeople("payment.bankTitle")}
                  </h3>
                  <div className="mt-3 grid gap-2 text-sm">
                    {[
                      [
                        tPeople("payment.bankName"),
                        salaryPaymentPrivateProfile?.bank_name,
                      ],
                      [
                        tPeople("payment.bankBranch"),
                        salaryPaymentPrivateProfile?.bank_branch_name,
                      ],
                      [
                        tPeople("payment.accountType"),
                        salaryPaymentPrivateProfile?.bank_account_type,
                      ],
                      [
                        tPeople("payment.accountNumber"),
                        salaryPaymentPrivateProfile?.bank_account_number,
                      ],
                      [
                        tPeople("payment.accountHolder"),
                        salaryPaymentPrivateProfile?.bank_account_holder,
                      ],
                      [
                        tPeople("payment.contactEmail"),
                        salaryPaymentPrivateProfile?.contact_email,
                      ],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 border-b border-[rgba(241,220,196,0.1)] py-1.5"
                      >
                        <span className={MUTED_TEXT}>{label}</span>
                        <span
                          className={cn(
                            "min-w-0 break-words text-right font-medium",
                            DARK_TEXT,
                          )}
                        >
                          {loadingSalaryPaymentEmployeeDetail ? (
                            <Loader2 className="ml-auto h-3.5 w-3.5 animate-spin text-[#E9A35E]" />
                          ) : (
                            value || tPeople("payment.noPaymentInfo")
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className={cn("rounded-[10px] p-4", GLASS_SUB_PANEL)}>
                  <h3 className={cn("text-sm font-semibold", DARK_TEXT)}>
                    {existingSalaryPayment
                      ? tPeople("payment.paidSummary")
                      : tPeople("payment.closeSummary")}
                  </h3>
                  <div className="mt-3 grid gap-2 text-sm">
                    <div className="flex justify-between border-b border-[rgba(241,220,196,0.12)] py-2">
                      <span className={MUTED_TEXT}>
                        {tPeople("payment.approvedHours")}
                      </span>
                      <span
                        className={cn("font-medium tabular-nums", DARK_TEXT)}
                      >
                        {(
                          existingSalaryPayment?.approved_hours ??
                          salaryPaymentPayroll.approvedHours
                        ).toFixed(1)}
                        h
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-[rgba(241,220,196,0.12)] py-2">
                      <span className={MUTED_TEXT}>
                        {tPeople("detail.fields.rate")}
                      </span>
                      <span
                        className={cn("font-medium tabular-nums", DARK_TEXT)}
                      >
                        {salaryPaymentRate != null
                          ? formatMoney(
                              salaryPaymentRate,
                              payrollCurrency,
                              appLocale,
                            )
                          : tPeople("common.needsRates")}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-[rgba(241,220,196,0.12)] py-2">
                      <span className={MUTED_TEXT}>
                        {tPeople("payment.baseSalary")}
                      </span>
                      <span
                        className={cn("font-semibold tabular-nums", DARK_TEXT)}
                      >
                        {formatMoney(
                          salaryPaymentBaseSalary,
                          payrollCurrency,
                          appLocale,
                        )}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <Label className={MUTED_TEXT}>
                        {tPeople("payment.bonus")}
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        className={GLASS_INPUT}
                        value={salaryPaymentForm.bonus_amount}
                        disabled={Boolean(existingSalaryPayment)}
                        onChange={(event) =>
                          setSalaryPaymentForm((current) => ({
                            ...current,
                            bonus_amount: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className={MUTED_TEXT}>
                        {tPeople("payment.comment")}
                      </Label>
                      <Textarea
                        className={cn("min-h-24 resize-none", GLASS_INPUT)}
                        value={salaryPaymentForm.comment}
                        disabled={Boolean(existingSalaryPayment)}
                        onChange={(event) =>
                          setSalaryPaymentForm((current) => ({
                            ...current,
                            comment: event.target.value,
                          }))
                        }
                        placeholder={tPeople("payment.commentPlaceholder")}
                      />
                    </div>
                    {existingSalaryPayment ? (
                      <div className="grid gap-2 rounded-[8px] bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
                        <span>
                          {tPeople("payment.paidAt", {
                            date: new Intl.DateTimeFormat(appLocale, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(new Date(existingSalaryPayment.paid_at)),
                          })}
                        </span>
                        {existingSalaryPayment.expense_id ? (
                          <span>{tPeople("payment.expenseRecorded")}</span>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="flex justify-between rounded-[8px] bg-[#FFF7E9]/8 px-3 py-2">
                      <span className={MUTED_TEXT}>
                        {tPeople("payment.total")}
                      </span>
                      <span
                        className={cn("font-semibold tabular-nums", DARK_TEXT)}
                      >
                        {formatMoney(
                          salaryPaymentTotal,
                          payrollCurrency,
                          appLocale,
                        )}
                      </span>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className={GLASS_BUTTON}
              onClick={() => setSalaryPaymentOpen(false)}
            >
              {tPeople("common.cancel")}
            </Button>
            {existingSalaryPayment ? null : (
              <Button
                type="button"
                className="bg-[#AB6E3C] text-white hover:bg-[#8A4E24]"
                onClick={handlePayEmployeeSalary}
                disabled={
                  !canCloseSalary ||
                  payingSalary ||
                  !salaryPaymentPayroll?.estimatedPayroll
                }
              >
                {payingSalary ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                {tPeople("payroll.markPaid")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
