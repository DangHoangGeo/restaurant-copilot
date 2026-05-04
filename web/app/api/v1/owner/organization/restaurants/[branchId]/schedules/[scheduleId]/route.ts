import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildAuthorizationService,
  requireOrgContext,
  requirePermission,
  requireRestaurantAccess,
} from "@/lib/server/authorization/service";
import {
  deleteBranchScheduleSlot,
  updateBranchScheduleSlot,
} from "@/lib/server/control/branch-schedules";
import { resolveOrgContext } from "@/lib/server/organizations/service";

const paramsSchema = z.object({
  branchId: z.string().uuid("Invalid branch ID"),
  scheduleId: z.string().uuid("Invalid schedule ID"),
});

const updateScheduleSchema = z
  .object({
    employee_id: z.string().uuid("Invalid employee ID").optional(),
    weekday: z.number().int().min(1).max(7).optional(),
    start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
    end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

async function authorize(branchId: string) {
  const ctx = await resolveOrgContext();
  const ctxError = requireOrgContext(ctx);
  if (ctxError) return { ctx: null, error: ctxError };

  const authz = buildAuthorizationService(ctx);
  const permError = requirePermission(authz, "employees");
  if (permError) return { ctx: null, error: permError };
  const accessError = requireRestaurantAccess(authz, branchId);
  if (accessError) return { ctx: null, error: accessError };

  return { ctx, error: null };
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ branchId: string; scheduleId: string }> },
) {
  const parsedParams = paramsSchema.safeParse(await params);
  if (!parsedParams.success) {
    return NextResponse.json({ error: "Invalid route parameters" }, { status: 400 });
  }

  const { branchId, scheduleId } = parsedParams.data;
  const { error } = await authorize(branchId);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsedBody = updateScheduleSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const schedule = await updateBranchScheduleSlot(branchId, {
      scheduleId,
      employeeId: parsedBody.data.employee_id,
      weekday: parsedBody.data.weekday,
      startTime: parsedBody.data.start_time,
      endTime: parsedBody.data.end_time,
    });

    return NextResponse.json({ schedule });
  } catch (updateError) {
    const status = (updateError as { status?: number }).status ?? 500;
    const message =
      updateError instanceof Error
        ? updateError.message
        : "Failed to update schedule";
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ branchId: string; scheduleId: string }> },
) {
  const parsedParams = paramsSchema.safeParse(await params);
  if (!parsedParams.success) {
    return NextResponse.json({ error: "Invalid route parameters" }, { status: 400 });
  }

  const { branchId, scheduleId } = parsedParams.data;
  const { error } = await authorize(branchId);
  if (error) return error;

  try {
    await deleteBranchScheduleSlot(branchId, scheduleId);
    return NextResponse.json({ success: true });
  } catch (deleteError) {
    const status = (deleteError as { status?: number }).status ?? 500;
    const message =
      deleteError instanceof Error
        ? deleteError.message
        : "Failed to delete schedule";
    return NextResponse.json({ error: message }, { status });
  }
}
