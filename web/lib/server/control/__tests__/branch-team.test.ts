/** @jest-environment node */

jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: jest.fn(),
  },
}));

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getBranchTeamPayrollData } from "../branch-team";
import type { OrgEmployeeRow } from "@/lib/server/organizations/queries";

const mockedFrom = jest.mocked(supabaseAdmin.from);

interface MockQueryResult {
  data: unknown;
  error: unknown;
}

interface MockQuery extends PromiseLike<MockQueryResult> {
  select: jest.Mock<MockQuery, []>;
  eq: jest.Mock<MockQuery, []>;
  gte: jest.Mock<MockQuery, []>;
  lt: jest.Mock<MockQuery, []>;
  lte: jest.Mock<MockQuery, []>;
  order: jest.Mock<MockQuery, []>;
  maybeSingle: jest.Mock<Promise<MockQueryResult>, []>;
}

function queryResult(data: unknown, error: unknown = null) {
  const result = { data, error };
  const query = {} as MockQuery;
  const promise = Promise.resolve(result);
  query.select = jest.fn(() => query);
  query.eq = jest.fn(() => query);
  query.gte = jest.fn(() => query);
  query.lt = jest.fn(() => query);
  query.lte = jest.fn(() => query);
  query.order = jest.fn(() => query);
  query.maybeSingle = jest.fn(() => promise);
  query.then = promise.then.bind(promise);

  return query;
}

const employees: OrgEmployeeRow[] = [
  {
    employee_id: "emp-manager",
    user_id: "user-manager",
    name: "Aiko Tanaka",
    email: "aiko@example.com",
    job_title: "manager",
    restaurant_id: "branch-a",
    restaurant_name: "Shinjuku",
    restaurant_subdomain: "shinjuku",
    is_active: true,
    created_at: null,
    private_profile: null,
  },
  {
    employee_id: "emp-chef",
    user_id: "user-chef",
    name: "Minh Nguyen",
    email: "minh@example.com",
    job_title: "chef",
    restaurant_id: "branch-a",
    restaurant_name: "Shinjuku",
    restaurant_subdomain: "shinjuku",
    is_active: true,
    created_at: null,
    private_profile: null,
  },
  {
    employee_id: "emp-other",
    user_id: "user-other",
    name: "Other Branch",
    email: "other@example.com",
    job_title: "server",
    restaurant_id: "branch-b",
    restaurant_name: "Kichijoji",
    restaurant_subdomain: "kichijoji",
    is_active: true,
    created_at: null,
    private_profile: null,
  },
];

describe("getBranchTeamPayrollData", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("keeps payroll branch-scoped and falls back to branch rates for org roles that are missing", async () => {
    mockedFrom.mockImplementation((table: string) => {
      switch (table) {
        case "schedules":
          return queryResult([
            {
              employee_id: "emp-manager",
              weekday: 1,
              start_time: "09:00:00",
              end_time: "17:00:00",
            },
            {
              employee_id: "emp-chef",
              weekday: 2,
              start_time: "10:00:00",
              end_time: "15:00:00",
            },
          ]) as never;
        case "orders":
          return queryResult([]) as never;
        case "attendance_approvals":
          return queryResult([{
            employee_id: "emp-manager",
            work_date: "2026-05-01",
            action: "approved",
            notes: "Hours checked",
            acted_at: "2026-05-02T00:00:00Z",
          }]) as never;
        case "attendance_daily_summaries":
          return queryResult([
            {
              employee_id: "emp-manager",
              work_date: "2026-05-01",
              total_hours: 10,
              status: "approved",
              has_exception: false,
            },
            {
              employee_id: "emp-chef",
              work_date: "2026-05-01",
              total_hours: 4,
              status: "approved",
              has_exception: false,
            },
            {
              employee_id: "emp-other",
              work_date: "2026-05-01",
              total_hours: 99,
              status: "approved",
              has_exception: false,
            },
          ]) as never;
        case "organization_restaurants":
          return queryResult({ organization_id: "org-1" }) as never;
        case "restaurant_role_pay_rates":
          return queryResult([
            {
              job_title: "chef",
              hourly_rate: 1200,
              currency: "JPY",
            },
          ]) as never;
        case "organization_role_pay_rates":
          return queryResult([
            {
              job_title: "manager",
              hourly_rate: 2000,
              currency: "JPY",
            },
          ]) as never;
        default:
          throw new Error(`Unexpected table ${table}`);
      }
    });

    const payroll = await getBranchTeamPayrollData({
      branchId: "branch-a",
      employees,
      timezone: "Asia/Tokyo",
      currency: "JPY",
      monthKey: "2026-05",
    });

    expect(payroll.totals.employeeCount).toBe(2);
    expect(payroll.employees.map((employee) => employee.employeeId)).toEqual([
      "emp-manager",
      "emp-chef",
    ]);
    expect(payroll.employees[0].dailyHours[0].approvalAction).toBe("approved");
    expect(payroll.employees[1].dailyHours[0].approvalAction).toBeNull();
    expect(payroll.totals.approvedHours).toBe(14);
    expect(payroll.totals.estimatedPayroll).toBe(24800);
    expect(payroll.totals.missingRateRoles).toEqual([]);
  });
});
