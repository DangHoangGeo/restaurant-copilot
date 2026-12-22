import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Store } from "lucide-react";
import { resolveFounderControlContext } from "@/lib/server/control/access";
import { Button } from "@/components/ui/button";
import { getUserFromRequest } from "@/lib/server/getUserFromRequest";
import { buildRootControlSectionUrl } from "@/lib/server/organizations/root-dashboard";
import { buildBranchPath } from "@/lib/branch-paths";

export default async function OnboardingPage({
  params,
}: {
  params: Promise<{ locale: string; branchId?: string }>;
}) {
  const { locale, branchId } = await params;
  const [founderContext, user] = await Promise.all([
    resolveFounderControlContext(),
    getUserFromRequest(),
  ]);

  if (founderContext) {
    if (!founderContext.organization.onboarding_completed_at) {
      redirect(
        buildRootControlSectionUrl(
          locale,
          "/control/onboarding",
          founderContext.organization.public_subdomain,
        ),
      );
    }

    if (
      user?.restaurantId &&
      founderContext.accessibleRestaurantIds.includes(user.restaurantId)
    ) {
      redirect(
        buildRootControlSectionUrl(
          locale,
          `/control/restaurants/${user.restaurantId}?tab=setup`,
          founderContext.organization.public_subdomain,
        ),
      );
    }
  }

  const t = await getTranslations({ locale, namespace: "owner.setup" });

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-md flex-col items-start justify-center gap-4 px-4 py-10">
      <Store className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
      <h1 className="text-2xl font-semibold leading-tight">
        {t("staffWaiting.title")}
      </h1>
      <p className="leading-7 text-muted-foreground">
        {t("staffWaiting.body")}
      </p>
      {/* Setup sends people back here until it is finished, so this checks again. */}
      <Button asChild size="lg" className="mt-2 min-h-12 w-full">
        <Link href={buildBranchPath(locale, branchId)} prefetch={false}>
          {t("staffWaiting.check")}
        </Link>
      </Button>
    </div>
  );
}
