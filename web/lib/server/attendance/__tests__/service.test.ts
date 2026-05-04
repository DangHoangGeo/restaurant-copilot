/** @jest-environment node */

jest.mock("../queries", () => ({
  assertEmployeeBelongsToRestaurant: jest.fn(),
  findCredentialByToken: jest.fn(),
  getActiveCredential: jest.fn(),
  getSummaryById: jest.fn(),
  insertApprovalRecord: jest.fn(),
  insertAttendanceEvent: jest.fn(),
  listDailySummaries: jest.fn(),
  listEventsForDay: jest.fn(),
  rotateCredential: jest.fn(),
  updateSummaryStatus: jest.fn(),
  upsertDailySummary: jest.fn(),
}));

import {
  findCredentialByToken,
  insertAttendanceEvent,
  listEventsForDay,
  upsertDailySummary,
} from "../queries";
import { processScanEvent, rebuildDailySummary } from "../service";
import type { AttendanceEvent } from "../types";

const mockedFindCredentialByToken = jest.mocked(findCredentialByToken);
const mockedInsertAttendanceEvent = jest.mocked(insertAttendanceEvent);
const mockedListEventsForDay = jest.mocked(listEventsForDay);
const mockedUpsertDailySummary = jest.mocked(upsertDailySummary);

const credential = {
  id: "credential-1",
  restaurant_id: "branch-1",
  employee_id: "employee-1",
  token: "token-1",
  manual_code: "ABC123",
  is_active: true,
  issued_at: "2026-05-01T00:00:00.000Z",
  expires_at: null,
  rotated_by: null,
  created_at: "2026-05-01T00:00:00.000Z",
};

function event(
  eventType: AttendanceEvent["event_type"],
  correctedEventType: AttendanceEvent["corrected_event_type"] = null,
): AttendanceEvent {
  return {
    id: `event-${eventType}-${correctedEventType ?? "raw"}`,
    restaurant_id: "branch-1",
    employee_id: "employee-1",
    work_date: "2026-05-04",
    event_type: eventType,
    corrected_event_type: correctedEventType,
    scanned_at: "2026-05-04T01:00:00.000Z",
    credential_id: credential.id,
    source: "qr_self",
    notes: null,
    created_by: null,
    created_at: "2026-05-04T01:00:00.000Z",
  };
}

describe("processScanEvent", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-05-04T01:30:00.000Z"));
    jest.clearAllMocks();
    mockedFindCredentialByToken.mockResolvedValue(credential);
    mockedInsertAttendanceEvent.mockImplementation(async (params) => ({
      ...event(params.eventType),
      id: "inserted-event",
      scanned_at: params.scannedAt,
      work_date: params.workDate,
      credential_id: params.credentialId ?? null,
      source: params.source,
    }));
    mockedUpsertDailySummary.mockImplementation(async (params) => ({
      id: "summary-1",
      restaurant_id: params.restaurantId,
      employee_id: params.employeeId,
      work_date: params.workDate,
      first_check_in: params.firstCheckIn,
      last_check_out: params.lastCheckOut,
      total_hours: params.totalHours,
      status: params.status ?? "pending",
      has_exception: params.hasException,
      exception_notes: params.exceptionNotes,
      approved_by: null,
      approved_at: null,
      created_at: "2026-05-04T01:30:00.000Z",
      updated_at: "2026-05-04T01:30:00.000Z",
    }));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("records a check-in when the staff member has not checked in today", async () => {
    mockedListEventsForDay.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const result = await processScanEvent({
      credentialToken: credential.token,
      restaurantId: credential.restaurant_id,
    });

    expect(result.eventType).toBe("check_in");
    expect(mockedInsertAttendanceEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "check_in" }),
    );
  });

  it("does not mark an open check-in as an exception while it is still today", async () => {
    mockedListEventsForDay.mockResolvedValueOnce([event("check_in")]);

    await rebuildDailySummary(
      credential.restaurant_id,
      credential.employee_id,
      "2026-05-04",
      { timezone: "Asia/Tokyo" },
    );

    expect(mockedUpsertDailySummary).toHaveBeenCalledWith(
      expect.objectContaining({
        hasException: false,
        exceptionNotes: null,
      }),
    );
  });

  it("marks a past open check-in as a missing check-out exception", async () => {
    jest.setSystemTime(new Date("2026-05-05T01:30:00.000Z"));
    mockedListEventsForDay.mockResolvedValueOnce([event("check_in")]);

    await rebuildDailySummary(
      credential.restaurant_id,
      credential.employee_id,
      "2026-05-04",
      { timezone: "Asia/Tokyo" },
    );

    expect(mockedUpsertDailySummary).toHaveBeenCalledWith(
      expect.objectContaining({
        hasException: true,
        exceptionNotes: "Missing check-out",
      }),
    );
  });

  it("buckets scanner events by the branch timezone", async () => {
    jest.setSystemTime(new Date("2026-05-03T16:30:00.000Z"));
    mockedListEventsForDay.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    await processScanEvent({
      credentialToken: credential.token,
      restaurantId: credential.restaurant_id,
      timezone: "UTC",
    });

    expect(mockedListEventsForDay).toHaveBeenCalledWith(
      credential.employee_id,
      "2026-05-03",
      credential.restaurant_id,
    );
    expect(mockedInsertAttendanceEvent).toHaveBeenCalledWith(
      expect.objectContaining({ workDate: "2026-05-03" }),
    );
  });

  it("records a check-out when the staff member already has an open check-in", async () => {
    mockedListEventsForDay
      .mockResolvedValueOnce([event("check_in")])
      .mockResolvedValueOnce([event("check_in"), event("check_out")]);

    const result = await processScanEvent({
      credentialToken: credential.token,
      restaurantId: credential.restaurant_id,
    });

    expect(result.eventType).toBe("check_out");
    expect(mockedInsertAttendanceEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "check_out" }),
    );
  });

  it("counts manual correction check-ins when inferring the next scan", async () => {
    mockedListEventsForDay
      .mockResolvedValueOnce([event("manual_correction", "check_in")])
      .mockResolvedValueOnce([
        event("manual_correction", "check_in"),
        event("check_out"),
      ]);

    await processScanEvent({
      credentialToken: credential.token,
      restaurantId: credential.restaurant_id,
    });

    expect(mockedInsertAttendanceEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "check_out" }),
    );
  });

  it("keeps explicit scan type support when it matches the current day state", async () => {
    mockedListEventsForDay.mockResolvedValueOnce([]).mockResolvedValueOnce([event("check_in")]);

    const result = await processScanEvent({
      credentialToken: credential.token,
      restaurantId: credential.restaurant_id,
      scanType: "check_in",
    });

    expect(result.eventType).toBe("check_in");
    expect(mockedInsertAttendanceEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "check_in" }),
    );
  });

  it("rejects another kiosk scan after the staff member already checked out today", async () => {
    mockedListEventsForDay.mockResolvedValueOnce([event("check_in"), event("check_out")]);

    await expect(
      processScanEvent({
        credentialToken: credential.token,
        restaurantId: credential.restaurant_id,
      }),
    ).rejects.toMatchObject({ status: 409 });

    expect(mockedInsertAttendanceEvent).not.toHaveBeenCalled();
  });

  it("rejects explicit check-in after the staff member already checked out today", async () => {
    mockedListEventsForDay.mockResolvedValueOnce([event("check_in"), event("check_out")]);

    await expect(
      processScanEvent({
        credentialToken: credential.token,
        restaurantId: credential.restaurant_id,
        scanType: "check_in",
      }),
    ).rejects.toMatchObject({ status: 409 });

    expect(mockedInsertAttendanceEvent).not.toHaveBeenCalled();
  });
});
