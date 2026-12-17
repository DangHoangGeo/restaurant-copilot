/** @jest-environment node */
import { NextRequest } from "next/server";

type Row = Record<string, unknown>;

const tables: Record<string, Row[]> = {};
let currentUser: { id: string } | null = null;
let rootAccess: Record<string, unknown> = {};

jest.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: currentUser }, error: null }),
    },
    rpc: async () => ({ data: false, error: null }),
  }),
}));

// next-intl ships ES modules Jest does not transform. Its real middleware only
// adds a missing locale prefix; every path below already has one.
jest.mock("next-intl/routing", () => ({
  defineRouting: (config: unknown) => config,
}));
jest.mock("next-intl/middleware", () => {
  const { NextResponse } = jest.requireActual("next/server");
  return () => () => NextResponse.next();
});

jest.mock("@/lib/logger", () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

jest.mock("@/lib/supabaseAdmin", () => {
  const query = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    const rows = () =>
      (tables[table] ?? []).filter((row) =>
        filters.every(([field, value]) => row[field] === value),
      );
    const chain = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      eq: (field: string, value: unknown) => {
        filters.push([field, value]);
        return chain;
      },
      single: async () => ({ data: rows()[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (value: { data: Row[]; error: null }) => unknown) =>
        resolve({ data: rows(), error: null }),
    };
    return chain;
  };
  return { supabaseAdmin: { from: query } };
});

jest.mock("@/lib/server/organizations/root-dashboard", () => ({
  ...jest.requireActual("@/lib/server/organizations/root-dashboard"),
  getRootDashboardAccess: async (userId: string) => rootAccess[userId] ?? null,
}));

import { middleware } from "./middleware";

const locales = ["en", "vi", "ja"] as const;
let userCounter = 0;

function signIn(): string {
  userCounter += 1;
  const id = `00000000-0000-4000-8000-${String(userCounter).padStart(12, "0")}`;
  currentUser = { id };
  return id;
}

function addFounder(onboardingCompletedAt: string | null): void {
  const id = signIn();
  rootAccess[id] = {
    organization_id: "org-1",
    role: "founder_full_control",
    public_subdomain: "pho",
    onboarding_completed_at: onboardingCompletedAt,
  };
}

function addBranchStaff(restaurant: Row): void {
  const id = signIn();
  tables.users.push({ id, restaurant_id: restaurant.id });
  tables.restaurants.push(restaurant);
}

async function visit(path: string, host = "coorder.ai") {
  const req = new NextRequest(`https://${host}${path}`, {
    headers: { host },
  });
  const res = await middleware(req);
  return res?.headers.get("location") ?? null;
}

// Organization URLs use the environment's host for the "pho" subdomain.
function orgPage(locale: string, path: string): RegExp {
  return new RegExp(`^https?://pho\\.[^/]+/${locale}${path}$`);
}

beforeEach(() => {
  currentUser = null;
  rootAccess = {};
  tables.users = [];
  tables.restaurants = [];
  tables.organization_restaurants = [];
  tables.user_restaurant_relationships = [];
});

describe.each(locales)("middleware rules for /%s", (locale) => {
  it("sends signed-out visitors from control to sign-in", async () => {
    expect(await visit(`/${locale}/control/overview`)).toBe(
      `https://coorder.ai/${locale}/login`,
    );
  });

  it("sends signed-out visitors from branch pages to sign-in", async () => {
    expect(await visit(`/${locale}/branch`, "pho.coorder.ai")).toBe(
      `https://pho.coorder.ai/${locale}/login`,
    );
  });

  it("keeps an unfinished founder in onboarding", async () => {
    addFounder(null);
    expect(await visit(`/${locale}/control/overview`, "pho.coorder.ai")).toMatch(
      orgPage(locale, "/control/onboarding"),
    );
  });

  it("sends a finished founder from onboarding to the overview", async () => {
    addFounder("2026-12-18T00:00:00Z");
    expect(await visit(`/${locale}/control/onboarding`, "pho.coorder.ai")).toMatch(
      orgPage(locale, "/control/overview"),
    );
  });

  it("sends a signed-in founder from sign-in to control", async () => {
    addFounder("2026-12-18T00:00:00Z");
    expect(await visit(`/${locale}/login`)).toMatch(
      orgPage(locale, "/control/overview"),
    );
  });

  it("holds staff of an unapproved branch on the pending page", async () => {
    addBranchStaff({
      id: "branch-1",
      subdomain: "pho",
      onboarded: true,
      is_verified: false,
      is_active: false,
      suspended_at: null,
    });
    expect(await visit(`/${locale}/branch`, "pho.coorder.ai")).toBe(
      `https://pho.coorder.ai/${locale}/pending-approval?reason=pending`,
    );
  });

  it("blocks platform pages on a restaurant host", async () => {
    expect(await visit(`/${locale}/platform`, "pho.coorder.ai")).toBe(
      `https://pho.coorder.ai/${locale}/`,
    );
  });

  it("moves legacy dashboard links to the branch workspace", async () => {
    expect(await visit(`/${locale}/dashboard/orders?tab=open`)).toBe(
      `https://coorder.ai/${locale}/branch/orders?tab=open`,
    );
  });

  it.each(["", "/menu", "/booking", "/history"])(
    "leaves the public restaurant page %s alone",
    async (page) => {
      expect(await visit(`/${locale}${page}`, "pho.coorder.ai")).toBeNull();
    },
  );
});
