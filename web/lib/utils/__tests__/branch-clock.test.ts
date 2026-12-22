import { branchIsoWeekday } from "../branch-clock";

describe("branchIsoWeekday", () => {
  // Friday 2026-12-18 16:30 UTC is already Saturday 01:30 in Tokyo.
  const lateFridayUtc = new Date("2026-12-18T16:30:00Z");

  it("uses the branch clock, not the device or server clock", () => {
    expect(branchIsoWeekday("Asia/Tokyo", lateFridayUtc)).toBe(6);
    expect(branchIsoWeekday("Asia/Ho_Chi_Minh", lateFridayUtc)).toBe(5);
    expect(branchIsoWeekday("UTC", lateFridayUtc)).toBe(5);
  });

  it("numbers Sunday 7, as menu weekday visibility does", () => {
    expect(branchIsoWeekday("Asia/Tokyo", new Date("2026-12-20T03:00:00Z"))).toBe(7);
  });

  it("falls back to Tokyo for a missing or unknown zone, like checkout", () => {
    expect(branchIsoWeekday(null, lateFridayUtc)).toBe(6);
    expect(branchIsoWeekday("Mars/Olympus", lateFridayUtc)).toBe(6);
  });
});
