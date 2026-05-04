/** @jest-environment node */

jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: jest.fn(),
  },
}));

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  createBranchScheduleSlot,
  updateBranchScheduleSlot,
} from "../branch-schedules";

const mockedFrom = jest.mocked(supabaseAdmin.from);

interface MockQueryResult {
  data: unknown;
  error: unknown;
}

interface MockQuery {
  select: jest.Mock<MockQuery, [string?]>;
  eq: jest.Mock<MockQuery, [string, unknown]>;
  insert: jest.Mock<MockQuery, [unknown]>;
  update: jest.Mock<MockQuery, [unknown]>;
  maybeSingle: jest.Mock<Promise<MockQueryResult>, []>;
  single: jest.Mock<Promise<MockQueryResult>, []>;
}

function query({
  maybeSingle,
  single,
}: {
  maybeSingle?: MockQueryResult;
  single?: MockQueryResult;
}) {
  const builder = {} as MockQuery;
  builder.select = jest.fn((_columns?: string) => builder);
  builder.eq = jest.fn((_column: string, _value: unknown) => builder);
  builder.insert = jest.fn((_values: unknown) => builder);
  builder.update = jest.fn((_values: unknown) => builder);
  builder.maybeSingle = jest.fn(async () => maybeSingle ?? { data: null, error: null });
  builder.single = jest.fn(async () => single ?? { data: null, error: null });
  return builder;
}

describe("branch schedule mutations", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("creates branch-scoped recurring slots only after verifying the employee belongs to the branch", async () => {
    const employeeQuery = query({
      maybeSingle: { data: { id: "emp-1" }, error: null },
    });
    const scheduleQuery = query({
      single: {
        data: {
          id: "slot-1",
          restaurant_id: "branch-1",
          employee_id: "emp-1",
          weekday: 5,
          start_time: "10:30:00",
          end_time: "16:00:00",
        },
        error: null,
      },
    });

    mockedFrom.mockImplementation((table: string) => {
      if (table === "employees") return employeeQuery as never;
      if (table === "schedules") return scheduleQuery as never;
      throw new Error(`Unexpected table ${table}`);
    });

    const slot = await createBranchScheduleSlot("branch-1", {
      actorUserId: "owner-1",
      employeeId: "emp-1",
      weekday: 5,
      startTime: "10:30",
      endTime: "16:00",
    });

    expect(employeeQuery.eq).toHaveBeenCalledWith("restaurant_id", "branch-1");
    expect(employeeQuery.eq).toHaveBeenCalledWith("is_active", true);
    expect(scheduleQuery.insert).toHaveBeenCalledWith({
      restaurant_id: "branch-1",
      employee_id: "emp-1",
      weekday: 5,
      start_time: "10:30:00",
      end_time: "16:00:00",
    });
    expect(slot.id).toBe("slot-1");
  });

  it("rejects invalid time ranges before writing the slot", async () => {
    const employeeQuery = query({
      maybeSingle: { data: { id: "emp-1" }, error: null },
    });
    const scheduleQuery = query({});

    mockedFrom.mockImplementation((table: string) => {
      if (table === "employees") return employeeQuery as never;
      if (table === "schedules") return scheduleQuery as never;
      throw new Error(`Unexpected table ${table}`);
    });

    await expect(
      createBranchScheduleSlot("branch-1", {
        actorUserId: "owner-1",
        employeeId: "emp-1",
        weekday: 2,
        startTime: "18:00",
        endTime: "10:00",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(scheduleQuery.insert).not.toHaveBeenCalled();
  });

  it("updates only a schedule slot owned by the selected branch", async () => {
    const existingQuery = query({
      maybeSingle: {
        data: {
          id: "slot-1",
          restaurant_id: "branch-1",
          employee_id: "emp-1",
          weekday: 1,
          start_time: "10:00:00",
          end_time: "15:00:00",
        },
        error: null,
      },
    });
    const updateQuery = query({
      single: {
        data: {
          id: "slot-1",
          restaurant_id: "branch-1",
          employee_id: "emp-1",
          weekday: 1,
          start_time: "11:00:00",
          end_time: "16:00:00",
        },
        error: null,
      },
    });
    mockedFrom
      .mockReturnValueOnce(existingQuery as never)
      .mockReturnValueOnce(updateQuery as never);

    await updateBranchScheduleSlot("branch-1", {
      scheduleId: "slot-1",
      startTime: "11:00",
      endTime: "16:00",
    });

    expect(existingQuery.eq).toHaveBeenCalledWith("id", "slot-1");
    expect(existingQuery.eq).toHaveBeenCalledWith("restaurant_id", "branch-1");
    expect(updateQuery.eq).toHaveBeenCalledWith("id", "slot-1");
    expect(updateQuery.eq).toHaveBeenCalledWith("restaurant_id", "branch-1");
  });
});
