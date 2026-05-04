import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildAuthorizationService,
  forbidden,
  requireOrgContext,
  requirePermission,
} from "@/lib/server/authorization/service";
import { getEmployeeBankAccountNumber } from "@/lib/server/organizations/queries";
import { resolveOrgContext } from "@/lib/server/organizations/service";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const updateEmployeeSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  job_title: z
    .enum(["manager", "chef", "server", "cashier", "part_time"])
    .optional(),
  gender: z.string().max(80).optional().nullable(),
  phone: z.string().max(80).optional().nullable(),
  contact_email: z
    .string()
    .email()
    .max(200)
    .optional()
    .nullable()
    .or(z.literal("")),
  address: z.string().max(500).optional().nullable(),
  facebook_url: z
    .string()
    .url()
    .max(500)
    .optional()
    .nullable()
    .or(z.literal("")),
  bank_name: z.string().max(160).optional().nullable(),
  bank_branch_name: z.string().max(160).optional().nullable(),
  bank_account_type: z.string().max(80).optional().nullable(),
  bank_account_number: z.string().max(120).optional().nullable(),
  bank_account_holder: z.string().max(160).optional().nullable(),
  tax_social_number: z.string().max(120).optional().nullable(),
  insurance_number: z.string().max(120).optional().nullable(),
});

const profileKeys = [
  "gender",
  "phone",
  "contact_email",
  "address",
  "facebook_url",
  "bank_name",
  "bank_branch_name",
  "bank_account_type",
  "bank_account_holder",
  "tax_social_number",
  "insurance_number",
] as const;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ employeeId: string }> },
) {
  const ctx = await resolveOrgContext();
  const ctxError = requireOrgContext(ctx);
  if (ctxError) return ctxError;

  const authz = buildAuthorizationService(ctx);
  if (!authz?.can("employees") && !authz?.can("finance_exports")) {
    return forbidden("Requires employee or finance permission");
  }

  const { employeeId } = await params;
  const { data: employee, error: employeeError } = await supabaseAdmin
    .from("employees")
    .select(
      "id, role, user_id, restaurant_id, is_active, created_at, restaurants(id, name, subdomain), users:users!employees_user_id_fkey(id, email, name), employee_private_profiles(gender, phone, contact_email, address, facebook_url, bank_name, bank_branch_name, bank_account_type, bank_account_holder, tax_social_number, insurance_number)",
    )
    .eq("id", employeeId)
    .maybeSingle();

  if (employeeError || !employee) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  if (!ctx!.accessibleRestaurantIds.includes(employee.restaurant_id as string)) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const restaurant = Array.isArray(employee.restaurants)
    ? employee.restaurants[0]
    : employee.restaurants;
  const user = Array.isArray(employee.users) ? employee.users[0] : employee.users;
  const profile = Array.isArray(employee.employee_private_profiles)
    ? employee.employee_private_profiles[0]
    : employee.employee_private_profiles;

  const bankAccountNumber = await getEmployeeBankAccountNumber(employeeId);

  return NextResponse.json({
    employee: {
      employee_id: employee.id,
      user_id: employee.user_id,
      name: user?.name ?? "",
      email: user?.email ?? "",
      job_title: employee.role,
      restaurant_id: employee.restaurant_id,
      restaurant_name: restaurant?.name ?? "",
      restaurant_subdomain: restaurant?.subdomain ?? "",
      is_active: employee.is_active,
      created_at: employee.created_at,
      private_profile: profile
        ? {
            ...profile,
            bank_account_number: bankAccountNumber,
          }
        : {
            gender: null,
            phone: null,
            contact_email: null,
            address: null,
            facebook_url: null,
            bank_name: null,
            bank_branch_name: null,
            bank_account_type: null,
            bank_account_number: bankAccountNumber,
            bank_account_holder: null,
            tax_social_number: null,
            insurance_number: null,
          },
    },
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ employeeId: string }> },
) {
  const ctx = await resolveOrgContext();
  const ctxError = requireOrgContext(ctx);
  if (ctxError) return ctxError;

  const authz = buildAuthorizationService(ctx);
  const permError = requirePermission(authz, "employees");
  if (permError) return permError;

  const { employeeId } = await params;
  const body = await req.json().catch(() => null);
  const parsed = updateEmployeeSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const hasPrivateProfileUpdate = profileKeys.some((key) =>
    Object.prototype.hasOwnProperty.call(parsed.data, key),
  );
  const hasBankAccountUpdate = Object.prototype.hasOwnProperty.call(
    parsed.data,
    "bank_account_number",
  );
  const hasProfileUpdate = hasPrivateProfileUpdate || hasBankAccountUpdate;

  if (!parsed.data.name && !parsed.data.job_title && !hasProfileUpdate) {
    return NextResponse.json(
      { error: "No update fields provided" },
      { status: 400 },
    );
  }

  const { data: employee, error: employeeError } = await supabaseAdmin
    .from("employees")
    .select("id, user_id, restaurant_id")
    .eq("id", employeeId)
    .maybeSingle();

  if (employeeError || !employee) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  if (
    !ctx!.accessibleRestaurantIds.includes(employee.restaurant_id as string)
  ) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  if (parsed.data.name) {
    const { error } = await supabaseAdmin
      .from("users")
      .update({
        name: parsed.data.name,
        updated_at: new Date().toISOString(),
      })
      .eq("id", employee.user_id);

    if (error) {
      return NextResponse.json(
        { error: "Failed to update employee name" },
        { status: 500 },
      );
    }
  }

  if (parsed.data.job_title) {
    const { error } = await supabaseAdmin
      .from("employees")
      .update({
        role: parsed.data.job_title,
        updated_at: new Date().toISOString(),
      })
      .eq("id", employeeId)
      .eq("restaurant_id", employee.restaurant_id);

    if (error) {
      return NextResponse.json(
        { error: "Failed to update employee role" },
        { status: 500 },
      );
    }
  }

  if (hasPrivateProfileUpdate) {
    const profileUpdate = Object.fromEntries(
      profileKeys
        .filter((key) => Object.prototype.hasOwnProperty.call(parsed.data, key))
        .map((key) => {
          const value = parsed.data[key];
          return [key, value === "" ? null : value];
        }),
    );

    const { error } = await supabaseAdmin
      .from("employee_private_profiles")
      .upsert(
        {
          employee_id: employeeId,
          restaurant_id: employee.restaurant_id,
          ...profileUpdate,
          updated_by: ctx!.member.user_id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "employee_id" },
      );

    if (error) {
      return NextResponse.json(
        { error: "Failed to update employee profile" },
        { status: 500 },
      );
    }
  }

  if (hasBankAccountUpdate) {
    const bankAccountNumber = parsed.data.bank_account_number;
    const { error } = await supabaseAdmin.rpc("set_employee_bank_account", {
      p_employee_id: employeeId,
      p_account_number: bankAccountNumber === "" ? null : bankAccountNumber,
      p_updated_by: ctx!.member.user_id,
    });

    if (error) {
      return NextResponse.json(
        { error: "Failed to update employee bank account" },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ success: true });
}
