import {
  ApprovalStatus,
  type ApprovalState,
} from "@/components/auth/ApprovalStatus";
import { parseCheckedAt } from "@/lib/server/auth/approval-page";

/** Where sign-in sends an owner whose company cannot open yet. */
export default async function PendingApprovalPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; checked?: string }>;
}) {
  const { reason, checked } = await searchParams;
  const state: ApprovalState =
    reason === "suspended" || reason === "rejected" ? reason : "pending";
  return <ApprovalStatus state={state} checkedAt={parseCheckedAt(checked)} />;
}
