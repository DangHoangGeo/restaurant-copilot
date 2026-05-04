import { supabaseAdmin } from "@/lib/supabaseAdmin";

export interface BranchSalaryEmployeePayment {
  id: string;
  restaurant_id: string;
  employee_id: string;
  month_key: string;
  approved_hours: number;
  hourly_rate: number | null;
  base_salary: number;
  bonus_amount: number;
  salary_total: number;
  currency: string;
  comment: string | null;
  expense_id: string | null;
  paid_by: string | null;
  paid_at: string;
}

export async function listBranchSalaryEmployeePayments(
  branchId: string,
  monthKey: string,
): Promise<BranchSalaryEmployeePayment[]> {
  const { data, error } = await supabaseAdmin
    .from("branch_salary_employee_payments")
    .select(
      "id, restaurant_id, employee_id, month_key, approved_hours, hourly_rate, base_salary, bonus_amount, salary_total, currency, comment, expense_id, paid_by, paid_at",
    )
    .eq("restaurant_id", branchId)
    .eq("month_key", monthKey)
    .order("paid_at", { ascending: false });

  if (error) {
    if (
      error.message.includes("branch_salary_employee_payments") &&
      error.message.includes("schema cache")
    ) {
      console.warn(
        "listBranchSalaryEmployeePayments: salary payment table is not available yet",
        error.message,
      );
      return [];
    }
    throw new Error(`listBranchSalaryEmployeePayments: ${error.message}`);
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    restaurant_id: row.restaurant_id as string,
    employee_id: row.employee_id as string,
    month_key: row.month_key as string,
    approved_hours: Number(row.approved_hours ?? 0),
    hourly_rate: row.hourly_rate == null ? null : Number(row.hourly_rate),
    base_salary: Number(row.base_salary ?? 0),
    bonus_amount: Number(row.bonus_amount ?? 0),
    salary_total: Number(row.salary_total ?? 0),
    currency: row.currency as string,
    comment: (row.comment as string | null) ?? null,
    expense_id: (row.expense_id as string | null) ?? null,
    paid_by: (row.paid_by as string | null) ?? null,
    paid_at: row.paid_at as string,
  }));
}

export async function listEmployeeSalaryPaymentHistory(
  employeeId: string,
): Promise<BranchSalaryEmployeePayment[]> {
  const { data, error } = await supabaseAdmin
    .from("branch_salary_employee_payments")
    .select(
      "id, restaurant_id, employee_id, month_key, approved_hours, hourly_rate, base_salary, bonus_amount, salary_total, currency, comment, expense_id, paid_by, paid_at",
    )
    .eq("employee_id", employeeId)
    .order("month_key", { ascending: false })
    .order("paid_at", { ascending: false });

  if (error) {
    if (
      error.message.includes("branch_salary_employee_payments") &&
      error.message.includes("schema cache")
    ) {
      console.warn(
        "listEmployeeSalaryPaymentHistory: salary payment table is not available yet",
        error.message,
      );
      return [];
    }
    throw new Error(`listEmployeeSalaryPaymentHistory: ${error.message}`);
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    restaurant_id: row.restaurant_id as string,
    employee_id: row.employee_id as string,
    month_key: row.month_key as string,
    approved_hours: Number(row.approved_hours ?? 0),
    hourly_rate: row.hourly_rate == null ? null : Number(row.hourly_rate),
    base_salary: Number(row.base_salary ?? 0),
    bonus_amount: Number(row.bonus_amount ?? 0),
    salary_total: Number(row.salary_total ?? 0),
    currency: row.currency as string,
    comment: (row.comment as string | null) ?? null,
    expense_id: (row.expense_id as string | null) ?? null,
    paid_by: (row.paid_by as string | null) ?? null,
    paid_at: row.paid_at as string,
  }));
}

export async function recordBranchSalaryEmployeePayment(input: {
  branchId: string;
  employeeId: string;
  monthKey: string;
  employeeName: string;
  approvedHours: number;
  hourlyRate: number | null;
  baseSalary: number;
  bonusAmount: number;
  currency: string;
  comment: string | null;
  actorUserId: string;
}): Promise<BranchSalaryEmployeePayment> {
  const salaryTotal = Number((input.baseSalary + input.bonusAmount).toFixed(2));

  const { data: existing, error: existingError } = await supabaseAdmin
    .from("branch_salary_employee_payments")
    .select("id")
    .eq("restaurant_id", input.branchId)
    .eq("employee_id", input.employeeId)
    .eq("month_key", input.monthKey)
    .maybeSingle();

  if (existingError) {
    throw new Error(`recordBranchSalaryEmployeePayment existing: ${existingError.message}`);
  }
  if (existing) {
    throw Object.assign(new Error("Salary already marked paid for this employee and month"), {
      status: 409,
    });
  }

  const { data: expense, error: expenseError } = await supabaseAdmin
    .from("expenses")
    .insert({
      restaurant_id: input.branchId,
      category: "payroll",
      description: `Salary ${input.monthKey} - ${input.employeeName}`,
      amount: salaryTotal,
      currency: input.currency,
      expense_date: `${input.monthKey}-01`,
      notes: input.comment
        ? `salary_employee_payment:${input.monthKey}:${input.employeeId}\n${input.comment}`
        : `salary_employee_payment:${input.monthKey}:${input.employeeId}`,
      created_by: input.actorUserId,
    })
    .select("id")
    .single();

  if (expenseError || !expense) {
    throw new Error(`recordBranchSalaryEmployeePayment expense: ${expenseError?.message ?? "missing expense"}`);
  }

  const { data, error } = await supabaseAdmin
    .from("branch_salary_employee_payments")
    .insert({
      restaurant_id: input.branchId,
      employee_id: input.employeeId,
      month_key: input.monthKey,
      approved_hours: input.approvedHours,
      hourly_rate: input.hourlyRate,
      base_salary: input.baseSalary,
      bonus_amount: input.bonusAmount,
      salary_total: salaryTotal,
      currency: input.currency,
      comment: input.comment,
      expense_id: expense.id,
      paid_by: input.actorUserId,
    })
    .select(
      "id, restaurant_id, employee_id, month_key, approved_hours, hourly_rate, base_salary, bonus_amount, salary_total, currency, comment, expense_id, paid_by, paid_at",
    )
    .single();

  if (error || !data) {
    await supabaseAdmin.from("expenses").delete().eq("id", expense.id);
    throw new Error(`recordBranchSalaryEmployeePayment insert: ${error?.message ?? "missing payment"}`);
  }

  return {
    id: data.id as string,
    restaurant_id: data.restaurant_id as string,
    employee_id: data.employee_id as string,
    month_key: data.month_key as string,
    approved_hours: Number(data.approved_hours ?? 0),
    hourly_rate: data.hourly_rate == null ? null : Number(data.hourly_rate),
    base_salary: Number(data.base_salary ?? 0),
    bonus_amount: Number(data.bonus_amount ?? 0),
    salary_total: Number(data.salary_total ?? 0),
    currency: data.currency as string,
    comment: (data.comment as string | null) ?? null,
    expense_id: (data.expense_id as string | null) ?? null,
    paid_by: (data.paid_by as string | null) ?? null,
    paid_at: data.paid_at as string,
  };
}
