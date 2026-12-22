import { redirect } from "next/navigation";
import {
  ApprovalStatus,
  type ApprovalState,
} from "@/components/auth/ApprovalStatus";
import { storedApproval } from "@/lib/server/auth/approval-page";

/**
 * Shown right after signup and when a signed-in founder's company is not
 * approved. A signed-in founder sees the stored status, not the one in the URL.
 */
export default async function SignupPendingApprovalPage({
  searchParams,
  params,
}: {
  searchParams: Promise<{ org?: string; status?: string }>;
  params: Promise<{ locale: string }>;
}) {
  const [{ org, status }, { locale }, stored] = await Promise.all([
    searchParams,
    params,
    storedApproval(),
  ]);
  if (stored?.status === "approved") {
    redirect(`/${locale}/control`);
  }
  const known = stored?.status ?? status;
  const state: ApprovalState =
    known === "rejected" || known === "suspended"
      ? known
      : known
        ? "pending"
        : "received";
  const subdomain = stored?.subdomain ?? org;
  return (
    <ApprovalStatus
      state={state}
      subdomain={
        subdomain && /^[a-z0-9-]{3,63}$/.test(subdomain) ? subdomain : undefined
      }
    />
  );
}
