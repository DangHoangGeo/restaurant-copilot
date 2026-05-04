import { supabaseAdmin } from "@/lib/supabaseAdmin";

export interface BranchScheduleSlotRow {
  id: string;
  restaurant_id: string;
  employee_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
}

export interface CreateBranchScheduleSlotInput {
  employeeId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  actorUserId: string;
}

export interface UpdateBranchScheduleSlotInput {
  scheduleId: string;
  employeeId?: string;
  weekday?: number;
  startTime?: string;
  endTime?: string;
}

function normalizeTime(value: string): string {
  return value.length === 5 ? `${value}:00` : value;
}

function assertValidTimeRange(startTime: string, endTime: string) {
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const [endHour, endMinute] = endTime.split(":").map(Number);
  const startMinutes = startHour * 60 + startMinute;
  const endMinutes = endHour * 60 + endMinute;

  if (endMinutes <= startMinutes) {
    throw Object.assign(new Error("End time must be after start time"), {
      status: 400,
    });
  }
}

async function assertEmployeeInBranch(employeeId: string, branchId: string) {
  const { data, error } = await supabaseAdmin
    .from("employees")
    .select("id")
    .eq("id", employeeId)
    .eq("restaurant_id", branchId)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to verify employee branch: ${error.message}`);
  }
  if (!data) {
    throw Object.assign(new Error("Employee not found in this branch"), {
      status: 404,
    });
  }
}

export async function createBranchScheduleSlot(
  branchId: string,
  input: CreateBranchScheduleSlotInput,
): Promise<BranchScheduleSlotRow> {
  await assertEmployeeInBranch(input.employeeId, branchId);

  const startTime = normalizeTime(input.startTime);
  const endTime = normalizeTime(input.endTime);
  assertValidTimeRange(startTime, endTime);

  const { data, error } = await supabaseAdmin
    .from("schedules")
    .insert({
      restaurant_id: branchId,
      employee_id: input.employeeId,
      weekday: input.weekday,
      start_time: startTime,
      end_time: endTime,
    })
    .select("id, restaurant_id, employee_id, weekday, start_time, end_time")
    .single();

  if (error) {
    throw new Error(`Failed to create schedule slot: ${error.message}`);
  }

  return data as BranchScheduleSlotRow;
}

export async function updateBranchScheduleSlot(
  branchId: string,
  input: UpdateBranchScheduleSlotInput,
): Promise<BranchScheduleSlotRow> {
  const { data: existing, error: existingError } = await supabaseAdmin
    .from("schedules")
    .select("id, employee_id, restaurant_id, weekday, start_time, end_time")
    .eq("id", input.scheduleId)
    .eq("restaurant_id", branchId)
    .maybeSingle();

  if (existingError) {
    throw new Error(`Failed to load schedule slot: ${existingError.message}`);
  }
  if (!existing) {
    throw Object.assign(new Error("Schedule slot not found"), { status: 404 });
  }

  const employeeId = input.employeeId ?? (existing.employee_id as string);
  if (input.employeeId) {
    await assertEmployeeInBranch(input.employeeId, branchId);
  }

  const startTime = normalizeTime(input.startTime ?? (existing.start_time as string));
  const endTime = normalizeTime(input.endTime ?? (existing.end_time as string));
  assertValidTimeRange(startTime, endTime);

  const { data, error } = await supabaseAdmin
    .from("schedules")
    .update({
      employee_id: employeeId,
      weekday: input.weekday ?? existing.weekday,
      start_time: startTime,
      end_time: endTime,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.scheduleId)
    .eq("restaurant_id", branchId)
    .select("id, restaurant_id, employee_id, weekday, start_time, end_time")
    .single();

  if (error) {
    throw new Error(`Failed to update schedule slot: ${error.message}`);
  }

  return data as BranchScheduleSlotRow;
}

export async function deleteBranchScheduleSlot(
  branchId: string,
  scheduleId: string,
): Promise<void> {
  const { error } = await supabaseAdmin
    .from("schedules")
    .delete()
    .eq("id", scheduleId)
    .eq("restaurant_id", branchId);

  if (error) {
    throw new Error(`Failed to delete schedule slot: ${error.message}`);
  }
}
