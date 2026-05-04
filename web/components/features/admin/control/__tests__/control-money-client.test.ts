jest.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

jest.mock("next/navigation", () => ({
  usePathname: () => "/en/control/finance",
  useRouter: () => ({ push: jest.fn() }),
}));

import {
  buildFinancePeriodChartData,
  type FinancePeriodChartDatum,
} from "../control-money-client";
import type { FinancePeriodReport } from "@/lib/server/finance/types";

const report = {
  periodType: "quarter",
  year: 2026,
  month: 4,
  quarter: 2,
  periodLabel: "Q2 2026",
  currency: "JPY",
  selectedRestaurantId: null,
  selectedRestaurantName: null,
  revenue_total: 300_000,
  discount_total: 0,
  net_sales_total: 300_000,
  estimated_sales_tax_total: 27_273,
  net_sales_ex_tax: 272_727,
  purchasing_total: 80_000,
  branch_expense_total: 20_000,
  company_expense_total: 10_000,
  combined_cost_total: 110_000,
  gross_profit_estimate: 162_727,
  approved_labor_hours: 120,
  labor_entry_count: 12,
  order_count: 100,
  branch_count: 2,
  branches_with_snapshot: 1,
  monthRows: [
    {
      year: 2026,
      month: 4,
      label: "Apr 2026",
      revenue_total: 100_000,
      discount_total: 0,
      net_sales_total: 100_000,
      estimated_sales_tax_total: 9_091,
      net_sales_ex_tax: 90_909,
      purchasing_total: 30_000,
      branch_expense_total: 8_000,
      company_expense_total: 3_000,
      combined_cost_total: 41_000,
      gross_profit_estimate: 49_909,
      approved_labor_hours: 40,
      order_count: 30,
      branches_with_snapshot: 1,
    },
    {
      year: 2026,
      month: 5,
      label: "May 2026",
      revenue_total: 200_000,
      discount_total: 0,
      net_sales_total: 200_000,
      estimated_sales_tax_total: 18_182,
      net_sales_ex_tax: 181_818,
      purchasing_total: 50_000,
      branch_expense_total: 12_000,
      company_expense_total: 7_000,
      combined_cost_total: 69_000,
      gross_profit_estimate: 112_818,
      approved_labor_hours: 80,
      order_count: 70,
      branches_with_snapshot: 0,
    },
  ],
  branchRows: [
    {
      restaurant_id: "branch-1",
      name: "Shibuya",
      tax_rate: 0.1,
      revenue_total: 300_000,
      discount_total: 0,
      net_sales_total: 300_000,
      estimated_sales_tax_total: 27_273,
      net_sales_ex_tax: 272_727,
      purchasing_total: 80_000,
      branch_expense_total: 20_000,
      combined_cost_total: 100_000,
      gross_profit_estimate: 172_727,
      approved_labor_hours: 120,
      branches_with_snapshot: 1,
    },
  ],
  companyExpenses: [],
} satisfies FinancePeriodReport;

function keysFor(data: FinancePeriodChartDatum[]): string[][] {
  return data.map((point) => Object.keys(point).sort());
}

describe("buildFinancePeriodChartData", () => {
  it("omits spending and profit keys when the caller can only view income", () => {
    const data = buildFinancePeriodChartData(report, true, false);

    expect(keysFor(data)).toEqual([
      ["label", "sales"],
      ["label", "sales"],
    ]);
    expect(data[0]).toEqual({ label: "Apr 2026", sales: 90_909 });
  });

  it("omits sales and profit keys when the caller can only view spending", () => {
    const data = buildFinancePeriodChartData(report, false, true);

    expect(keysFor(data)).toEqual([
      ["label", "spending"],
      ["label", "spending"],
    ]);
    expect(data[1]).toEqual({ label: "May 2026", spending: 69_000 });
  });

  it("includes profit only when both income and spending are visible", () => {
    const data = buildFinancePeriodChartData(report, true, true);

    expect(keysFor(data)).toEqual([
      ["label", "profit", "sales", "spending"],
      ["label", "profit", "sales", "spending"],
    ]);
    expect(data[0].profit).toBe(49_909);
  });
});
