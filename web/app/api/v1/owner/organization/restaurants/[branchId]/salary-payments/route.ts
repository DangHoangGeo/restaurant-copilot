import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildAuthorizationService,
  requireOrgContext,
} from "@/lib/server/authorization/service";
import { getBranchTeamPayrollData } from "@/lib/server/control/branch-team";
import {
  listBranchSalaryEmployeePayments,
  recordBranchSalaryEmployeePayment,
} from "@/lib/server/control/salary-payments";
import { listOrganizationEmployees } from "@/lib/server/organizations/queries";
import { resolveOrgContext } from "@/lib/server/organizations/service";

const paymentSchema = z.object({
  employee_id: z.string().uuid(),
  month_key: z.string().regex(/^\d{4}-\d{2}$/),
  bonus_amount: z.coerce.number().min(0).default(0),
  comment: z.string().trim().max(1000).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ branchId: string }> },
) {
  const { branchId } = await params;
  const ctx = await resolveOrgContext();
  const ctxError = requireOrgContext(ctx);
  if (ctxError) return ctxError;

  const authz = buildAuthorizationService(ctx);
  if (!authz?.can("employees") || !authz.can("finance_exports")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!authz.canAccessRestaurant(branchId)) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const monthKey = req.nextUrl.searchParams.get("month_key");
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) {
    return NextResponse.json({ error: "Invalid month_key" }, { status: 400 });
  }

  const payments = await listBranchSalaryEmployeePayments(branchId, monthKey);
  return NextResponse.json({ payments });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ branchId: string }> },
) {
  const { branchId } = await params;
  const ctx = await resolveOrgContext();
  const ctxError = requireOrgContext(ctx);
  if (ctxError) return ctxError;

  const authz = buildAuthorizationService(ctx);
  if (!authz?.can("employees") || !authz.can("finance_exports")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!authz.canAccessRestaurant(branchId)) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = paymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const employees = (await listOrganizationEmployees([branchId])).filter(
    (employee) => employee.restaurant_id === branchId,
  );
  const employee = employees.find(
    (item) => item.employee_id === parsed.data.employee_id,
  );
  if (!employee) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  const payroll = await getBranchTeamPayrollData({
    branchId,
    employees,
    timezone: ctx!.organization.timezone,
    currency: ctx!.organization.currency,
    monthKey: parsed.data.month_key,
  });
  const payrollEmployee = payroll.employees.find(
    (item) => item.employeeId === parsed.data.employee_id,
  );
  if (!payrollEmployee) {
    return NextResponse.json({ error: "Employee payroll not found" }, { status: 404 });
  }
  if (payrollEmployee.estimatedPayroll == null) {
    return NextResponse.json(
      { error: "Set the hourly rate before marking salary paid" },
      { status: 422 },
    );
  }

  const hourlyRate =
    payroll.rolePayRates.find((rate) => rate.jobTitle === payrollEmployee.jobTitle)
      ?.hourlyRate ?? null;

  try {
    const payment = await recordBranchSalaryEmployeePayment({
      branchId,
      employeeId: parsed.data.employee_id,
      monthKey: parsed.data.month_key,
      employeeName: employee.name,
      approvedHours: payrollEmployee.approvedHours,
      hourlyRate,
      baseSalary: payrollEmployee.estimatedPayroll,
      bonusAmount: parsed.data.bonus_amount,
      currency: ctx!.organization.currency ?? "JPY",
      comment: parsed.data.comment || null,
      actorUserId: ctx!.member.user_id,
    });

    return NextResponse.json({ payment }, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    const message = error instanceof Error ? error.message : "Could not record salary payment";
    return NextResponse.json({ error: message }, { status });
  }
}
