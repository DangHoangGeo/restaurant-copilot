import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getLocalDateString } from "@/lib/server/dashboard/dates";
import type { OrgEmployeeRow } from "@/lib/server/organizations/queries";

const JOB_TITLES = [
  "manager",
  "chef",
  "server",
  "cashier",
  "part_time",
] as const;
const DEMAND_HOURS = [
  9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
] as const;
type JobTitle = (typeof JOB_TITLES)[number];

interface ScheduleRow {
  id: string;
  employee_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
}

interface AttendanceSummaryRow {
  employee_id: string;
  work_date: string;
  first_check_in: string | null;
  last_check_out: string | null;
  total_hours: number | null;
  status: "pending" | "approved" | "rejected" | "correction_pending";
  has_exception: boolean;
  exception_notes: string | null;
}

interface AttendanceApprovalRow {
  employee_id: string;
  work_date: string;
  action: "approved" | "rejected";
  notes: string | null;
  acted_at: string;
}

interface RolePayRateRow {
  job_title: JobTitle;
  hourly_rate: number;
  currency: string;
}

interface OrganizationRestaurantRow {
  organization_id: string;
}

interface OrderHistoryRow {
  created_at: string;
}

export interface BranchRolePayRate {
  jobTitle: JobTitle;
  hourlyRate: number | null;
  currency: string;
}

export interface BranchEmployeeScheduleSlot {
  id: string;
  weekday: number;
  startTime: string;
  endTime: string;
  hours: number;
}

export interface BranchEmployeeDailyHour {
  workDate: string;
  firstCheckIn: string | null;
  lastCheckOut: string | null;
  totalHours: number | null;
  status: "pending" | "approved" | "rejected" | "correction_pending";
  hasException: boolean;
  exceptionNotes: string | null;
  approvalNotes: string | null;
  approvalAction: "approved" | "rejected" | null;
  approvalActedAt: string | null;
}

export interface BranchTeamEmployeeSummary {
  employeeId: string;
  userId: string;
  name: string;
  email: string;
  jobTitle: string;
  weeklySchedule: BranchEmployeeScheduleSlot[];
  weeklyScheduledHours: number;
  monthlyScheduledHours: number;
  approvedHours: number;
  pendingHours: number;
  pendingSummaries: number;
  hasException: boolean;
  estimatedPayroll: number | null;
  dailyHours: BranchEmployeeDailyHour[];
}

export interface BranchTeamPayrollData {
  monthKey: string;
  monthLabel: string;
  rolePayRates: BranchRolePayRate[];
  employees: BranchTeamEmployeeSummary[];
  totals: {
    employeeCount: number;
    weeklyScheduledHours: number;
    approvedHours: number;
    pendingHours: number;
    pendingSummaries: number;
    estimatedPayroll: number | null;
    missingRateRoles: string[];
  };
  demand: {
    from: string;
    to: string;
    totalOrders: number;
    hours: Array<{
      date: string;
      weekday: number;
      hour: number;
      orderCount: number;
      intensity: number;
    }>;
  };
}

function monthBounds(monthKey: string): { from: string; to: string } {
  const [yearString, monthString] = monthKey.split("-");
  const year = Number(yearString);
  const month = Number(monthString);
  const lastDay = new Date(year, month, 0).getDate();

  return {
    from: `${monthKey}-01`,
    to: `${monthKey}-${String(lastDay).padStart(2, "0")}`,
  };
}

function buildMonthLabel(monthKey: string): string {
  const [yearString, monthString] = monthKey.split("-");
  const year = Number(yearString);
  const month = Number(monthString);

  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, 1));
}

function weekdayOccurrencesInMonth(monthKey: string, weekday: number): number {
  const [yearString, monthString] = monthKey.split("-");
  const year = Number(yearString);
  const month = Number(monthString);
  const lastDay = new Date(year, month, 0).getDate();
  let count = 0;

  for (let day = 1; day <= lastDay; day += 1) {
    const jsDay = new Date(year, month - 1, day).getDay();
    const isoWeekday = jsDay === 0 ? 7 : jsDay;
    if (isoWeekday === weekday) {
      count += 1;
    }
  }

  return count;
}

function calculateDurationHours(startTime: string, endTime: string): number {
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const [endHour, endMinute] = endTime.split(":").map(Number);
  const startMinutes = startHour * 60 + startMinute;
  const endMinutes = endHour * 60 + endMinute;
  const durationMinutes = Math.max(endMinutes - startMinutes, 0);
  return parseFloat((durationMinutes / 60).toFixed(2));
}

function nextDateString(dateString: string): string {
  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + 1));
  return date.toISOString().slice(0, 10);
}

function weekdayFromDateString(dateString: string): number {
  const [year, month, day] = dateString.split("-").map(Number);
  const jsDay = new Date(year, month - 1, day).getDay();
  return jsDay === 0 ? 7 : jsDay;
}

function localOrderDemandParts(
  value: string,
  timezone?: string | null,
): { date: string; weekday: number; hour: number } | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone ?? "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      hour12: false,
    }).formatToParts(new Date(value));
    const weekdayText = parts.find((part) => part.type === "weekday")?.value;
    const hourText = parts.find((part) => part.type === "hour")?.value;
    const yearText = parts.find((part) => part.type === "year")?.value;
    const monthText = parts.find((part) => part.type === "month")?.value;
    const dayText = parts.find((part) => part.type === "day")?.value;
    const weekdayMap: Record<string, number> = {
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
      Sun: 7,
    };
    const weekday = weekdayText ? weekdayMap[weekdayText] : undefined;
    const hour = hourText ? Number(hourText) : NaN;
    if (!weekday || !yearText || !monthText || !dayText || Number.isNaN(hour)) {
      return null;
    }
    return {
      date: `${yearText}-${monthText}-${dayText}`,
      weekday,
      hour: hour === 24 ? 0 : hour,
    };
  } catch {
    return null;
  }
}

function buildDemandHistory(params: {
  orders: OrderHistoryRow[];
  timezone?: string | null;
  from: string;
  to: string;
}): BranchTeamPayrollData["demand"] {
  const counts = new Map<string, number>();

  for (const order of params.orders) {
    const parts = localOrderDemandParts(order.created_at, params.timezone);
    if (
      !parts ||
      !DEMAND_HOURS.includes(parts.hour as (typeof DEMAND_HOURS)[number])
    ) {
      continue;
    }
    const key = `${parts.date}:${parts.hour}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const maxCount = Math.max(0, ...counts.values());
  const dates: Array<{ date: string; weekday: number }> = [];
  for (
    let current = params.from;
    current <= params.to;
    current = nextDateString(current)
  ) {
    dates.push({
      date: current,
      weekday: weekdayFromDateString(current),
    });
  }
  const hours = dates.flatMap(({ date, weekday }) =>
    DEMAND_HOURS.map((hour) => {
      const orderCount = counts.get(`${date}:${hour}`) ?? 0;
      return {
        date,
        weekday,
        hour,
        orderCount,
        intensity: maxCount > 0 ? orderCount / maxCount : 0,
      };
    }),
  );

  return {
    from: params.from,
    to: params.to,
    totalOrders: params.orders.length,
    hours,
  };
}

export async function getBranchTeamPayrollData(params: {
  branchId: string;
  employees: OrgEmployeeRow[];
  timezone?: string | null;
  currency?: string | null;
  monthKey?: string | null;
}): Promise<BranchTeamPayrollData> {
  const { branchId, employees, timezone, currency } = params;
  const localToday = getLocalDateString(timezone);
  const monthKey = params.monthKey?.match(/^\d{4}-\d{2}$/)
    ? params.monthKey
    : localToday.slice(0, 7);
  const { from, to } = monthBounds(monthKey);

  const [
    schedulesResult,
    summariesResult,
    approvalsResult,
    organizationResult,
    branchPayRatesResult,
    orderHistoryResult,
  ] = await Promise.all([
    supabaseAdmin
      .from("schedules")
      .select("id, employee_id, weekday, start_time, end_time")
      .eq("restaurant_id", branchId)
      .order("weekday", { ascending: true })
      .order("start_time", { ascending: true }),
    supabaseAdmin
      .from("attendance_daily_summaries")
      .select(
        "employee_id, work_date, first_check_in, last_check_out, total_hours, status, has_exception, exception_notes",
      )
      .eq("restaurant_id", branchId)
      .gte("work_date", from)
      .lte("work_date", to)
      .order("work_date", { ascending: true }),
    supabaseAdmin
      .from("attendance_approvals")
      .select("employee_id, work_date, action, notes, acted_at")
      .eq("restaurant_id", branchId)
      .gte("work_date", from)
      .lte("work_date", to)
      .order("acted_at", { ascending: true }),
    supabaseAdmin
      .from("organization_restaurants")
      .select("organization_id")
      .eq("restaurant_id", branchId)
      .maybeSingle(),
    supabaseAdmin
      .from("restaurant_role_pay_rates")
      .select("job_title, hourly_rate, currency")
      .eq("restaurant_id", branchId),
    supabaseAdmin
      .from("orders")
      .select("created_at")
      .eq("restaurant_id", branchId)
      .eq("status", "completed")
      .gte("created_at", `${from}T00:00:00.000Z`)
      .lt("created_at", `${nextDateString(to)}T00:00:00.000Z`),
  ]);
  const organizationId = (
    organizationResult.data as OrganizationRestaurantRow | null
  )?.organization_id;
  const organizationPayRatesResult = organizationId
    ? await supabaseAdmin
        .from("organization_role_pay_rates")
        .select("job_title, hourly_rate, currency")
        .eq("organization_id", organizationId)
    : { data: null };

  const latestApprovalByEmployeeDate = (
    (approvalsResult.data ?? []) as AttendanceApprovalRow[]
  ).reduce<Map<string, AttendanceApprovalRow>>((map, row) => {
    map.set(`${row.employee_id}:${row.work_date}`, row);
    return map;
  }, new Map());

  const scheduleRows = ((schedulesResult.data ?? []) as ScheduleRow[]).reduce<
    Map<string, BranchEmployeeScheduleSlot[]>
  >((map, row) => {
    const existing = map.get(row.employee_id) ?? [];
    existing.push({
      id: row.id,
      weekday: row.weekday,
      startTime: row.start_time,
      endTime: row.end_time,
      hours: calculateDurationHours(row.start_time, row.end_time),
    });
    map.set(row.employee_id, existing);
    return map;
  }, new Map());

  const attendanceRows = (summariesResult.data ?? []) as AttendanceSummaryRow[];
  const dailyHoursByEmployee = attendanceRows.reduce<
    Map<string, BranchEmployeeDailyHour[]>
  >((map, row) => {
    const rows = map.get(row.employee_id) ?? [];
    const approval =
      latestApprovalByEmployeeDate.get(`${row.employee_id}:${row.work_date}`) ??
      null;
    rows.push({
      workDate: row.work_date,
      firstCheckIn: row.first_check_in,
      lastCheckOut: row.last_check_out,
      totalHours: row.total_hours == null ? null : Number(row.total_hours),
      status: row.status,
      hasException: row.has_exception,
      exceptionNotes: row.exception_notes,
      approvalNotes: approval?.notes ?? null,
      approvalAction: approval?.action ?? null,
      approvalActedAt: approval?.acted_at ?? null,
    });
    map.set(row.employee_id, rows);
    return map;
  }, new Map());
  const attendanceByEmployee = attendanceRows.reduce<
    Map<
      string,
      {
        approvedHours: number;
        pendingHours: number;
        pendingSummaries: number;
        hasException: boolean;
      }
    >
  >((map, row) => {
    const existing = map.get(row.employee_id) ?? {
      approvedHours: 0,
      pendingHours: 0,
      pendingSummaries: 0,
      hasException: false,
    };

    const totalHours = Number(row.total_hours ?? 0);
    if (row.status === "approved") {
      existing.approvedHours += totalHours;
    }
    if (row.status === "pending" || row.status === "correction_pending") {
      existing.pendingHours += totalHours;
      existing.pendingSummaries += 1;
    }
    existing.hasException =
      existing.hasException || (row.has_exception && row.status !== "approved");
    map.set(row.employee_id, existing);
    return map;
  }, new Map());

  const organizationPayRatesMap = new Map(
    ((organizationPayRatesResult.data ?? []) as RolePayRateRow[]).map((row) => [
      row.job_title,
      {
        jobTitle: row.job_title,
        hourlyRate: Number(row.hourly_rate),
        currency: row.currency,
      },
    ]),
  );

  const branchPayRatesMap = new Map(
    ((branchPayRatesResult.data ?? []) as RolePayRateRow[]).map((row) => [
      row.job_title,
      {
        jobTitle: row.job_title,
        hourlyRate: Number(row.hourly_rate),
        currency: row.currency,
      },
    ]),
  );

  const rolePayRatesMap = new Map<JobTitle, BranchRolePayRate>();
  for (const jobTitle of JOB_TITLES) {
    const organizationRate = organizationPayRatesMap.get(jobTitle);
    const branchFallbackRate = branchPayRatesMap.get(jobTitle);
    const resolvedRate = organizationRate ?? branchFallbackRate;
    if (resolvedRate) {
      rolePayRatesMap.set(jobTitle, resolvedRate);
    }
  }

  const rolePayRates: BranchRolePayRate[] = JOB_TITLES.map((jobTitle) => {
    const organizationRate = organizationPayRatesMap.get(jobTitle);
    const branchFallbackRate = branchPayRatesMap.get(jobTitle);
    const resolvedRate = organizationRate ?? branchFallbackRate;

    return {
      jobTitle,
      hourlyRate: resolvedRate?.hourlyRate ?? null,
      currency: resolvedRate?.currency ?? currency ?? "JPY",
    };
  });

  const branchEmployees = employees.filter(
    (employee) => employee.restaurant_id === branchId,
  );

  const employeeSummaries = branchEmployees.map<BranchTeamEmployeeSummary>(
    (employee) => {
      const weeklySchedule = scheduleRows.get(employee.employee_id) ?? [];
      const weeklyScheduledHours = parseFloat(
        weeklySchedule.reduce((sum, slot) => sum + slot.hours, 0).toFixed(2),
      );
      const monthlyScheduledHours = parseFloat(
        weeklySchedule
          .reduce(
            (sum, slot) =>
              sum +
              slot.hours * weekdayOccurrencesInMonth(monthKey, slot.weekday),
            0,
          )
          .toFixed(2),
      );
      const attendance = attendanceByEmployee.get(employee.employee_id) ?? {
        approvedHours: 0,
        pendingHours: 0,
        pendingSummaries: 0,
        hasException: false,
      };
      const roleRate =
        rolePayRatesMap.get(employee.job_title as JobTitle)?.hourlyRate ?? null;

      return {
        employeeId: employee.employee_id,
        userId: employee.user_id,
        name: employee.name,
        email: employee.email,
        jobTitle: employee.job_title,
        weeklySchedule,
        weeklyScheduledHours,
        monthlyScheduledHours,
        approvedHours: parseFloat(attendance.approvedHours.toFixed(2)),
        pendingHours: parseFloat(attendance.pendingHours.toFixed(2)),
        pendingSummaries: attendance.pendingSummaries,
        hasException: attendance.hasException,
        estimatedPayroll:
          roleRate != null
            ? parseFloat((attendance.approvedHours * roleRate).toFixed(2))
            : null,
        dailyHours: dailyHoursByEmployee.get(employee.employee_id) ?? [],
      };
    },
  );

  const missingRateRoles = JOB_TITLES.filter(
    (jobTitle) =>
      employeeSummaries.some((employee) => employee.jobTitle === jobTitle) &&
      !rolePayRatesMap.has(jobTitle),
  );
  const estimatedPayrollValues = employeeSummaries
    .map((employee) => employee.estimatedPayroll)
    .filter((value): value is number => value != null);

  return {
    monthKey,
    monthLabel: buildMonthLabel(monthKey),
    rolePayRates,
    employees: employeeSummaries,
    totals: {
      employeeCount: employeeSummaries.length,
      weeklyScheduledHours: parseFloat(
        employeeSummaries
          .reduce((sum, employee) => sum + employee.weeklyScheduledHours, 0)
          .toFixed(2),
      ),
      approvedHours: parseFloat(
        employeeSummaries
          .reduce((sum, employee) => sum + employee.approvedHours, 0)
          .toFixed(2),
      ),
      pendingHours: parseFloat(
        employeeSummaries
          .reduce((sum, employee) => sum + employee.pendingHours, 0)
          .toFixed(2),
      ),
      pendingSummaries: employeeSummaries.reduce(
        (sum, employee) => sum + employee.pendingSummaries,
        0,
      ),
      estimatedPayroll:
        estimatedPayrollValues.length ===
        employeeSummaries.filter((employee) => employee.approvedHours > 0)
          .length
          ? parseFloat(
              estimatedPayrollValues
                .reduce((sum, value) => sum + value, 0)
                .toFixed(2),
            )
          : null,
      missingRateRoles,
    },
    demand: buildDemandHistory({
      orders: (orderHistoryResult.data ?? []) as OrderHistoryRow[],
      timezone,
      from,
      to,
    }),
  };
}
