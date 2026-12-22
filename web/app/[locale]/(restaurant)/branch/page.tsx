import { setRequestLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { getUserFromRequest } from '@/lib/server/getUserFromRequest';
import { buildBranchPath } from '@/lib/branch-paths';
import { USER_ROLES } from '@/lib/constants';

export default async function DashboardPage({
  params
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getUserFromRequest();

  if (!user?.restaurantId) {
    redirect(`/${locale}/login`);
  }

  // Servers and other staff without a company role cannot open the branch
  // dashboard (see ensureBranchRouteContext). Send them to the order queue,
  // which they can use, instead of a "not found" page after sign-in.
  const canOpenDashboard =
    user.organization !== null ||
    user.role === USER_ROLES.OWNER ||
    user.role === USER_ROLES.MANAGER;
  if (!canOpenDashboard) {
    redirect(buildBranchPath(locale, null, 'orders'));
  }

  redirect(buildBranchPath(locale, user.restaurantId));
}
