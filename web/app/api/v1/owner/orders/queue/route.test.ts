/** @jest-environment node */

jest.mock("@/lib/server/rateLimit", () => ({
  RATE_LIMIT_CONFIGS: { STAFF_ADDRESS: { max: 600, window: "60s" }, STAFF_ACTOR: { max: 120, window: "60s" } },
  protectEndpoint: jest.fn().mockResolvedValue(null),
  rateLimitByKey: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/lib/server/getUserFromRequest", () => ({ getUserFromRequest: jest.fn() }));
jest.mock("@/lib/server/orders/branch-queue", () => {
  const actual = jest.requireActual("@/lib/server/orders/branch-queue");
  return { ...actual, getBranchOrderQueue: jest.fn() };
});

import { NextRequest } from "next/server";
import { GET } from "./route";
import { getUserFromRequest, type AuthUser } from "@/lib/server/getUserFromRequest";
import { BranchQueueError, getBranchOrderQueue } from "@/lib/server/orders/branch-queue";

const getUser = jest.mocked(getUserFromRequest);
const read = jest.mocked(getBranchOrderQueue);

function user(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    userId: "u1",
    email: undefined,
    restaurantId: "ueno",
    subdomain: "pilot-a",
    role: "server",
    restaurantSettings: null,
    organization: null,
    ...overrides,
  };
}
const request = (query = "") => new NextRequest(`https://pilot.example/api/v1/owner/orders/queue${query}`);

describe("GET /api/v1/owner/orders/queue", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    read.mockResolvedValue({ branch: { id: "ueno" } } as Awaited<ReturnType<typeof getBranchOrderQueue>>);
  });

  it("reads the actor's resolved branch, never a submitted one", async () => {
    getUser.mockResolvedValue(user());
    const response = await GET(request("?branchId=ueno&date=2026-12-20"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(read).toHaveBeenCalledWith("ueno", { serviceDate: "2026-12-20" });
  });

  it("returns 409 when another tab switched the active branch", async () => {
    getUser.mockResolvedValue(user({ restaurantId: "kanda" }));
    const response = await GET(request("?branchId=ueno"));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ success: false, error: "scope_changed" });
    expect(read).not.toHaveBeenCalled();
  });

  it("refuses signed-out actors and organization roles without order access", async () => {
    getUser.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(401);
    getUser.mockResolvedValue(
      user({
        role: "owner",
        organization: {
          organizationId: "org",
          role: "accountant_readonly",
          accessibleRestaurantIds: ["ueno"],
          permissionOverrides: {},
        },
      }),
    );
    expect((await GET(request())).status).toBe(403);
    expect(read).not.toHaveBeenCalled();
  });

  it("maps invalid dates and read failures without leaking details", async () => {
    getUser.mockResolvedValue(user());
    read.mockRejectedValueOnce(new BranchQueueError("invalid_date"));
    expect((await GET(request("?date=2027-01-01"))).status).toBe(400);
    const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    read.mockRejectedValueOnce(new Error("relation orders does not exist at host db.internal"));
    const failed = await GET(request());
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ success: false, error: "unavailable" });
    expect(JSON.stringify(spy.mock.calls)).not.toContain("db.internal");
    spy.mockRestore();
  });
});
