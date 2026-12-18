export const DEFAULT_BRANCH_TIMEZONE = "Asia/Tokyo";

const ISO_WEEKDAYS: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

/**
 * ISO weekday (Monday 1 … Sunday 7) on the branch's own clock. Menu
 * weekday visibility uses this rule on the guest's phone and at checkout,
 * so a guest abroad or a phone on another timezone sees what the kitchen
 * will accept.
 */
export function branchIsoWeekday(
  timezone: string | null | undefined,
  now: Date = new Date(),
): number {
  const read = (zone: string) =>
    ISO_WEEKDAYS[
      new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: zone }).format(now)
    ];
  try {
    return read(timezone || DEFAULT_BRANCH_TIMEZONE) ?? read(DEFAULT_BRANCH_TIMEZONE);
  } catch {
    // Unknown zone name: same fallback as the database.
    return read(DEFAULT_BRANCH_TIMEZONE);
  }
}
