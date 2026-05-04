import { notFound, redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { ensureBranchRouteContext } from "@/lib/server/organizations/branch-route";
import { buildAuthorizationService } from "@/lib/server/authorization/service";
import { resolveFounderControlContext } from "@/lib/server/control/access";
import { buildBranchPath } from "@/lib/branch-paths";
import { DashboardClientContent } from "../../dashboard-client-content";
import { OrdersClientContent } from "../../orders/orders-client-content";
import { MenuClientContent } from "../../menu/menu-client-content";
import { ProfessionalMenuItemEditor } from "@/components/features/admin/menu/professional-menu-item-editor";
import { TablesClientContent } from "../../tables/tables-client-content";
import { BookingsClientContent } from "../../bookings/bookings-client-content";
import { ReportsClientContent } from "../../reports/reports-client-content";
import EmployeesClientContent from "../../employees/employees-client-content";
import PurchasingPage from "../../purchasing/page";
import FinancePage from "../../finance/page";
import PromotionsPage from "../../promotions/page";
import StaffPage from "../../staff/page";
import ProfilePage from "../../profile/page";
import OnboardingPage from "../../onboarding/page";
import { getBranchMenuWorkspace } from "@/lib/server/organizations/menu-inheritance";
import { getBranchTeamPayrollData } from "@/lib/server/control/branch-team";
import {
  listOrganizationEmployees,
} from "@/lib/server/organizations/queries";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getLocalDateString } from "@/lib/server/dashboard/dates";

type BranchSearchParams = Record<string, string | string[] | undefined>;

const BRANCH_PAGE_CLASS = "mx-auto w-full max-w-[1440px]";

async function getBranchDisplay(branchId: string): Promise<{
  name: string;
  subdomain: string | null;
  timezone: string | null;
  currency: string | null;
}> {
  const { data } = await supabaseAdmin
    .from("restaurants")
    .select("name, subdomain, timezone, currency")
    .eq("id", branchId)
    .maybeSingle();

  const row = data as
    | {
        name: string | null;
        subdomain: string | null;
        timezone: string | null;
        currency: string | null;
      }
    | null;

  return {
    name: row?.name ?? "Branch team",
    subdomain: row?.subdomain ?? null,
    timezone: row?.timezone ?? null,
    currency: row?.currency ?? null,
  };
}

export default async function BranchScopedPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; branchId: string; slug?: string[] }>;
  searchParams: Promise<BranchSearchParams>;
}) {
  const [{ locale, branchId, slug }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  setRequestLocale(locale);

  const routeSlug = slug ?? [];
  const isAllowedNestedRoute =
    (routeSlug[0] === "menu" && routeSlug[1] === "new") ||
    (routeSlug[0] === "employees" &&
      (routeSlug[1] === "schedule" ||
        routeSlug[1] === "scanner" ||
        routeSlug[1] === "staff" ||
        routeSlug[1] === "hours" ||
        routeSlug[1] === "performance"));

  if (routeSlug.length > 1 && !isAllowedNestedRoute) {
    notFound();
  }

  const suffix =
    routeSlug.length === 0
      ? ""
      : routeSlug[0] === "employees" || routeSlug[0] === "menu"
        ? routeSlug.join("/")
        : routeSlug[0];

  const branchAccess = await ensureBranchRouteContext({
    locale,
    branchId,
    suffix,
    searchParams: resolvedSearchParams,
  });

  switch (routeSlug[0]) {
    case undefined:
      return (
        <div className={BRANCH_PAGE_CLASS}>
          <DashboardClientContent />
        </div>
      );
    case "orders":
      return (
        <div className={BRANCH_PAGE_CLASS}>
          <OrdersClientContent />
        </div>
      );
    case "menu":
      if (routeSlug[1] === "new") {
        const workspace = await getBranchMenuWorkspace(branchId);
        return (
          <div className={BRANCH_PAGE_CLASS}>
            <ProfessionalMenuItemEditor
              mode="branch"
              branchId={branchId}
              categories={workspace.categories.map((category) => ({
                id: category.id,
                name_en: category.name_en,
                name_ja: category.name_ja,
                name_vi: category.name_vi,
                itemCount: category.menu_items.length,
              }))}
              locale={locale}
              returnHref={buildBranchPath(locale, branchId, "menu")}
            />
          </div>
        );
      }
      return (
        <div className={BRANCH_PAGE_CLASS}>
          <MenuClientContent branchId={branchId} />
        </div>
      );
    case "tables":
      return (
        <div className={BRANCH_PAGE_CLASS}>
          <TablesClientContent />
        </div>
      );
    case "bookings":
      return (
        <div className={BRANCH_PAGE_CLASS}>
          <BookingsClientContent />
        </div>
      );
    case "reports":
      return (
        <div className={BRANCH_PAGE_CLASS}>
          <ReportsClientContent />
        </div>
      );
    case "employees": {
      const employeesView =
        routeSlug[1] === "schedule" ||
        routeSlug[1] === "scanner" ||
        routeSlug[1] === "staff" ||
        routeSlug[1] === "hours" ||
        routeSlug[1] === "performance"
          ? routeSlug[1]
          : "today";
      const monthKey =
        typeof resolvedSearchParams.month === "string" &&
        /^\d{4}-\d{2}$/.test(resolvedSearchParams.month)
          ? resolvedSearchParams.month
          : null;
      const [branchEmployees, branchDisplay] =
        await Promise.all([
          listOrganizationEmployees([branchId]),
          getBranchDisplay(branchId),
        ]);
      const authz = buildAuthorizationService(branchAccess.organizationContext);
      const canManageEmployees = branchAccess.organizationContext
        ? (authz?.can("employees") ?? false)
        : branchAccess.user.role === "owner" || branchAccess.user.role === "manager";
      const canManageAttendance = branchAccess.organizationContext
        ? (authz?.can("attendance_approvals") ?? false)
        : branchAccess.user.role === "owner" || branchAccess.user.role === "manager";
      const resolvedEmployeesView =
        (employeesView === "hours" || employeesView === "scanner") &&
        !canManageAttendance
          ? "today"
          : (employeesView === "schedule" ||
                employeesView === "performance" ||
                employeesView === "staff") &&
              !canManageEmployees
          ? "today"
          : employeesView;
      const currency =
        branchAccess.organizationContext?.organization.currency ??
        branchDisplay.currency ??
        "JPY";
      const payroll = await getBranchTeamPayrollData({
        branchId,
        employees: branchEmployees,
        timezone:
          branchAccess.organizationContext?.organization.timezone ??
          branchDisplay.timezone,
        currency,
        monthKey,
      });
      const dailyDate = getLocalDateString(
        branchAccess.organizationContext?.organization.timezone ??
          branchDisplay.timezone,
      );

      return (
        <div className={BRANCH_PAGE_CLASS}>
          <EmployeesClientContent
            branchId={branchId}
            branchName={
              branchEmployees[0]?.restaurant_name ?? branchDisplay.name
            }
            branchSubdomain={
              branchEmployees[0]?.restaurant_subdomain ??
              branchDisplay.subdomain
            }
            employees={branchEmployees}
            payroll={payroll}
            currency={currency}
            monthKey={payroll.monthKey}
            dailyDate={dailyDate}
            ownerPeopleHref={`/${locale}/control/people?branch=${branchId}&month=${payroll.monthKey}`}
            view={resolvedEmployeesView}
            canManageEmployees={canManageEmployees}
            canManageAttendance={canManageAttendance}
          />
        </div>
      );
    }
    case "purchasing":
      return <PurchasingPage params={Promise.resolve({ locale, branchId })} />;
    case "finance":
      return (
        <FinancePage
          params={Promise.resolve({ locale, branchId })}
          searchParams={Promise.resolve({
            year:
              typeof resolvedSearchParams.year === "string"
                ? resolvedSearchParams.year
                : undefined,
            month:
              typeof resolvedSearchParams.month === "string"
                ? resolvedSearchParams.month
                : undefined,
          })}
        />
      );
    case "promotions":
      return <PromotionsPage params={Promise.resolve({ locale, branchId })} />;
    case "staff":
      return <StaffPage params={Promise.resolve({ locale, branchId })} />;
    case "profile":
      return <ProfilePage />;
    case "onboarding":
      return <OnboardingPage params={Promise.resolve({ locale, branchId })} />;
    case "settings": {
      const founderContext = await resolveFounderControlContext();
      redirect(
        founderContext
          ? `/${locale}/control/settings`
          : buildBranchPath(locale, branchId),
      );
    }
    case "homepage": {
      const founderContext = await resolveFounderControlContext();
      redirect(
        founderContext
          ? `/${locale}/control/homepage`
          : buildBranchPath(locale, branchId),
      );
    }
    case "branches": {
      const founderContext = await resolveFounderControlContext();
      redirect(
        founderContext
          ? `/${locale}/control/restaurants`
          : buildBranchPath(locale, branchId),
      );
    }
    case "organization": {
      const founderContext = await resolveFounderControlContext();
      redirect(
        founderContext
          ? `/${locale}/control/people`
          : buildBranchPath(locale, branchId),
      );
    }
    default:
      notFound();
  }
}
