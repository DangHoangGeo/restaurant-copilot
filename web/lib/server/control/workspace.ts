import { buildAuthorizationService } from "@/lib/server/authorization/service";
import type { OrgContext } from "@/lib/server/organizations/types";
import {
  getFounderControlOverview,
  type FounderControlOverviewData,
} from "./overview";

export function controlAccess(ctx: OrgContext) {
  const auth = buildAuthorizationService(ctx)!;
  const income = auth.can("reports") || auth.can("finance_exports");
  const spending = auth.can("purchases") || auth.can("finance_exports");
  const operator =
    auth.role === "founder_full_control" || auth.role === "founder_operations";
  return {
    income,
    spending,
    finance: income || spending,
    employees: auth.can("employees"),
    payroll: spending && (auth.can("employees") || auth.can("finance_exports")),
    people: auth.can("employees") || auth.canManageMembers(),
    restaurants: operator && auth.can("restaurant_settings"),
    settings: auth.canChangeOrgSettings() && auth.can("organization_settings"),
    addBranch: auth.canManageMembers() && auth.can("restaurant_settings"),
    shared: ctx.member.shop_scope === "all_shops",
  };
}

// Only send permitted fields across the Server Component boundary.
export function presentOverview(
  data: FounderControlOverviewData,
  access: ReturnType<typeof controlAccess>,
) {
  const month = data.current_month;
  const comparison = access.income && access.spending;
  return {
    access,
    date: data.date,
    timezone: data.timezone,
    today: access.income ? data.total_today_revenue : null,
    open: access.restaurants ? data.total_open_orders : null,
    month: {
      year: month.year,
      month: month.month,
      sales: access.income ? month.revenue_total : null,
      costs: access.spending ? month.combined_cost_total : null,
      profit: comparison ? month.gross_profit_estimate : null,
      closed: access.finance ? month.branches_with_snapshot : null,
    },
    branches: data.branches.map((b) => ({
      id: b.restaurant_id,
      name: b.name,
      code: access.restaurants ? b.code : null,
      onboarded: access.restaurants ? b.onboarded : null,
      open: access.restaurants ? b.open_orders_count : null,
      staff: access.employees ? b.employee_count : null,
      revenue: access.income ? b.monthly_revenue : null,
      costs: access.spending ? b.monthly_spending : null,
      profit: comparison ? b.monthly_gross_profit : null,
      closed: access.finance ? b.has_closed_snapshot : null,
    })),
    daily_revenue_30d: comparison ? data.daily_revenue_30d : [],
    monthly_trend_6m: comparison ? data.monthly_trend_6m : [],
    top_items_30d: access.income ? data.top_items_30d : [],
    payroll_current_month: access.payroll ? data.payroll_current_month : null,
  };
}
export type ControlWorkspace = ReturnType<typeof presentOverview>;

export async function getControlWorkspace(ctx: OrgContext, locale: string) {
  const access = controlAccess(ctx);
  const data = await getFounderControlOverview({
    organizationId: ctx.organization.id,
    accessibleRestaurantIds: ctx.accessibleRestaurantIds,
    timezone: ctx.organization.timezone,
    locale,
    includeCompanyExpenses: access.shared && access.spending,
  });
  return presentOverview(data, access);
}
