/** @jest-environment node */
import { NextRequest } from "next/server";
import { POST } from "./route";

const BRANCH = "11111111-1111-4111-8111-111111111111";
const calls: string[] = [];
let completedAt: string | null = null;
let restaurantUpdateError: { message: string } | null = null;

const mockUpdateOrganization = jest.fn(
  async (_orgId: string, updates: Record<string, unknown>) => {
    calls.push("onboarding_completed_at" in updates ? "org:complete" : "org:details");
    return { success: true, organization: { id: "org-1", ...updates } };
  },
);

jest.mock("@/lib/server/organizations/service", () => ({
  resolveOrgContext: async () => ({
    organization: { id: "org-1", approval_status: "approved", onboarding_completed_at: completedAt },
  }),
  updateOrganization: (orgId: string, updates: Record<string, unknown>) =>
    mockUpdateOrganization(orgId, updates),
}));
jest.mock("@/lib/server/authorization/service", () => ({
  requireOrgContext: () => null,
  buildAuthorizationService: () => ({ canChangeOrgSettings: () => true }),
  forbidden: (message: string) => Response.json({ error: message }, { status: 403 }),
}));
jest.mock("@/lib/server/organizations/shared-menu", () => ({
  ensureOrganizationSharedCategories: async () => true,
}));
jest.mock("@/lib/server/customer-cache", () => ({
  invalidateCustomerPublicCache: async () => undefined,
}));

function query(table: string) {
  const builder = {
    select: () => builder,
    eq: () => builder,
    update: () => {
      calls.push(`${table}:update`);
      return builder;
    },
    delete: () => {
      calls.push(`${table}:delete`);
      return builder;
    },
    insert: () => {
      calls.push(`${table}:insert`);
      return builder;
    },
    maybeSingle: async () => ({ data: { restaurant_id: BRANCH }, error: null }),
    single: async () => ({ data: { id: BRANCH }, error: null }),
    then: (resolve: (value: { error: { message: string } | null }) => unknown) =>
      resolve({ error: table === "restaurants" ? restaurantUpdateError : null }),
  };
  return builder;
}
jest.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (table: string) => query(table) } }));

const body = {
  name: "Pho Pilot",
  country: "JP",
  timezone: "Asia/Tokyo",
  currency: "JPY",
  brand_color: "#c8773e",
  primary_branch: {
    id: BRANCH,
    name: "Pho Pilot Shinjuku",
    branch_code: "pho-pilot",
    default_language: "vi",
    tax: 0.1,
    hero_title_en: "Pho Pilot",
  },
};

const submit = () =>
  POST(
    new NextRequest("http://localhost/api/v1/owner/organization/onboarding", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  calls.length = 0;
  completedAt = null;
  restaurantUpdateError = null;
  mockUpdateOrganization.mockClear();
});

it("marks onboarding complete only after the branch is saved", async () => {
  const response = await submit();
  expect(response.status).toBe(200);
  expect(calls).toEqual(["org:details", "restaurants:update", "org:complete"]);
});

it("leaves onboarding open when the branch save fails so the founder can resume", async () => {
  restaurantUpdateError = { message: "injected" };
  const response = await submit();
  expect(response.status).toBe(500);
  expect(calls).toEqual(["org:details", "restaurants:update"]);
  expect(calls).not.toContain("org:complete");
});

it("treats a repeat after completion as done without rewriting branch data", async () => {
  completedAt = "2026-12-18T00:00:00Z";
  const response = await submit();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ success: true, alreadyCompleted: true });
  expect(calls).toEqual([]);
});
