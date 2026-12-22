import { resolveFounderControlContext } from "@/lib/server/control/access";

export type ApprovalReason = "pending" | "rejected" | "suspended";

/** The status to show an applicant, strongest refusal first. */
export function approvalReason(restaurant: {
  suspended_at: string | null;
  approval_status?: string | null;
}): ApprovalReason {
  if (restaurant.suspended_at != null) return "suspended";
  return restaurant.approval_status === "rejected" ? "rejected" : "pending";
}

/** Reads an epoch-millisecond query value; ignores anything implausible. */
export function parseCheckedAt(
  value: string | undefined,
  now: number = Date.now(),
): number | undefined {
  const time = Number(value);
  const hour = 3_600_000;
  return Number.isFinite(time) && time > now - 24 * hour && time < now + hour
    ? time
    : undefined;
}

/** The signed-in founder's stored status, which outranks anything in the URL. */
export async function storedApproval(): Promise<{
  status: string;
  subdomain: string;
} | null> {
  const context = await resolveFounderControlContext();
  if (!context) return null;
  const { approval_status, public_subdomain, slug } = context.organization;
  return { status: approval_status, subdomain: public_subdomain || slug };
}
