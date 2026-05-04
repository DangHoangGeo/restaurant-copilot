import { notFound, redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { buildBranchPath } from "@/lib/branch-paths";
import { getUserFromRequest } from "@/lib/server/getUserFromRequest";
import { resolveOrgContext } from "@/lib/server/organizations/service";

export default async function EmployeesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [ctx, user] = await Promise.all([
    resolveOrgContext(),
    getUserFromRequest(),
  ]);
  const branchId = ctx?.accessibleRestaurantIds[0] ?? user?.restaurantId;

  if (!branchId) {
    notFound();
  }

  redirect(buildBranchPath(locale, branchId, "employees"));
}
