/** @jest-environment node */
import type {
  OrgContext,
  OrgMemberRole,
  ShopScope,
} from "@/lib/server/organizations/types";
import { getControlWorkspace } from "../workspace";

const tables = jest.fn();
jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: { from: (name: string) => tables(name) },
}));
jest.mock("@/lib/server/organizations/queries", () => ({
  listOrganizationBranches: async () => [
    { id: "ueno", name: "Ueno", phone: "private", subdomain: "ueno" },
    { id: "kanda", name: "Kanda", subdomain: "kanda" },
  ],
}));
jest.mock("@/lib/server/finance/service", () => ({
  getMonthlyRollupForBranches: async () => ({
    snapshots: [],
    branch_count: 1,
    branches_with_snapshot: 0,
  }),
}));

function context(role: OrgMemberRole, scope: ShopScope = "selected_shops") {
  return {
    organization: { id: "pilot", timezone: "Asia/Tokyo" },
    member: { role, shop_scope: scope },
    accessibleRestaurantIds: ["ueno"],
    permissionOverrides: new Map(),
  } as OrgContext;
}
function query(rows: unknown[], error = false) {
  const chain = jest.fn().mockReturnThis();
  return {
    data: error ? null : rows,
    error: error ? { message: "failed" } : null,
    select: chain,
    eq: chain,
    neq: chain,
    not: chain,
    in: chain,
    gte: chain,
    lte: chain,
  };
}
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date("2026-03-31T16:00:00Z"));
  tables.mockImplementation((name: string) =>
    query(
      name === "organization_finance_expenses"
        ? [{ expense_date: "2026-04-01", amount: 600 }]
        : [],
    ),
  );
});
afterEach(() => {
  jest.useRealTimers();
  tables.mockReset();
});

it("keeps company expenses and unrelated branches out of a selected-shop response", async () => {
  const data = await getControlWorkspace(context("founder_operations"), "ja");
  expect(data.date).toBe("2026-04-01");
  expect(data.month).toMatchObject({ year: 2026, month: 4, costs: 0 });
  expect(tables).not.toHaveBeenCalledWith("organization_finance_expenses");
  expect(data.branches.map((b) => b.id)).toEqual(["ueno"]);
  expect(data.branches[0]).not.toHaveProperty("phone");
  expect(data.access).toMatchObject({
    restaurants: true,
    settings: false,
    addBranch: false,
  });
});
it("shows shared spend once to a company owner", async () => {
  const result = await getControlWorkspace(
    context("founder_full_control", "all_shops"),
    "vi",
  );
  expect(result.month).toMatchObject({ costs: 600, profit: -600 });
  expect(result.branches[0].costs).toBe(0);
});
it("keeps finance readers out of branch operations", async () => {
  const data = await getControlWorkspace(context("accountant_readonly"), "vi");
  expect(data.access).toMatchObject({
    restaurants: false,
    finance: true,
    people: false,
    settings: false,
  });
  expect(data.branches[0]).toMatchObject({
    open: null,
    staff: null,
    code: null,
    revenue: 0,
  });
});
it("applies overrides before serializing summaries and trends", async () => {
  const ctx = context("founder_operations");
  ctx.permissionOverrides.set("reports", false);
  ctx.permissionOverrides.set("employees", false);
  const data = await getControlWorkspace(ctx, "en");
  expect(data).toMatchObject({
    today: null,
    month: { sales: null, profit: null },
    payroll_current_month: null,
    daily_revenue_30d: [],
    monthly_trend_6m: [],
  });
  expect(data.branches[0]).toMatchObject({
    revenue: null,
    staff: null,
    profit: null,
  });
});
it("distinguishes a failed read or missing branch from zero activity", async () => {
  const ctx = context("founder_operations");
  tables.mockReturnValueOnce(query([], true));
  await expect(getControlWorkspace(ctx, "vi")).rejects.toThrow(
    "Incomplete control overview",
  );
  ctx.accessibleRestaurantIds.push("missing");
  await expect(getControlWorkspace(ctx, "vi")).rejects.toThrow(
    "Incomplete branch list",
  );
});
