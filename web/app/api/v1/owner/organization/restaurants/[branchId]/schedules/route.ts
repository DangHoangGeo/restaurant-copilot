import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildAuthorizationService,
  requireOrgContext,
  requirePermission,
  requireRestaurantAccess,
} from "@/lib/server/authorization/service";
import { createBranchScheduleSlot } from "@/lib/server/control/branch-schedules";
import { resolveOrgContext } from "@/lib/server/organizations/service";

const createScheduleSchema = z.object({
  employee_id: z.string().uuid("Invalid employee ID"),
  weekday: z.number().int().min(1).max(7),
  start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ branchId: string }> },
) {
  const { branchId } = await params;
  const ctx = await resolveOrgContext();
  const ctxError = requireOrgContext(ctx);
  if (ctxError) return ctxError;

  const authz = buildAuthorizationService(ctx);
  const permError = requirePermission(authz, "employees");
  if (permError) return permError;
  const accessError = requireRestaurantAccess(authz, branchId);
  if (accessError) return accessError;

  const body = await req.json().catch(() => null);
  const parsed = createScheduleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const schedule = await createBranchScheduleSlot(branchId, {
      employeeId: parsed.data.employee_id,
      weekday: parsed.data.weekday,
      startTime: parsed.data.start_time,
      endTime: parsed.data.end_time,
      actorUserId: ctx!.member.user_id,
    });

    return NextResponse.json({ schedule }, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    const message =
      error instanceof Error ? error.message : "Failed to create schedule";
    return NextResponse.json({ error: message }, { status });
  }
}
