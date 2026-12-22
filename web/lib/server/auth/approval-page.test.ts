/** @jest-environment node */
import { approvalReason, parseCheckedAt } from "./approval-page";

jest.mock("@/lib/server/control/access", () => ({
  resolveFounderControlContext: jest.fn(),
}));

it.each([
  [{ suspended_at: null, approval_status: "pending" }, "pending"],
  [{ suspended_at: null, approval_status: "rejected" }, "rejected"],
  [{ suspended_at: null }, "pending"],
  [{ suspended_at: "2026-12-01", approval_status: "rejected" }, "suspended"],
])("reads %j as %s", (restaurant, reason) => {
  expect(approvalReason(restaurant)).toBe(reason);
});

it("ignores a check time that cannot be recent", () => {
  const now = 1_800_000_000_000;
  expect(parseCheckedAt(String(now - 1000), now)).toBe(now - 1000);
  for (const value of [
    undefined,
    "",
    "soon",
    "0",
    String(now + 7_200_000),
    String(now - 90_000_000),
  ]) {
    expect(parseCheckedAt(value, now)).toBeUndefined();
  }
});
