/** @jest-environment node */
import { GET } from "./route";

const getUser = jest.fn();
const resolveAccess = jest.fn();
const loadWorkspace = jest.fn();

jest.mock("@/lib/server/getUserFromRequest", () => ({
  getUserFromRequest: () => getUser(),
}));
jest.mock("@/lib/server/organizations/service", () => ({
  resolveOrgContext: async () => null,
}));
jest.mock("@/lib/server/organizations/branch-route", () => ({
  resolveScopedBranchRouteAccess: (branchId: string) => resolveAccess(branchId),
}));
jest.mock("@/lib/server/organizations/menu-inheritance", () => ({
  getBranchMenuWorkspace: (branchId: string) => loadWorkspace(branchId),
}));
jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        eq: (_column: string, id: string) => ({
          single: async () => ({
            data: { id, name: "Ueno", subdomain: "ueno" },
            error: null,
          }),
        }),
      }),
    }),
  },
}));

const owner = {
  userId: "u1",
  restaurantId: null,
  role: null,
  organization: { role: "founder_full_control", permissionOverrides: {} },
};

const read = (query = "") =>
  GET(
    new Request(`http://localhost/api/v1/owner/branch-menu/workspace${query}`),
  );

beforeEach(() => {
  jest.clearAllMocks();
  loadWorkspace.mockResolvedValue({ categories: [] });
});

describe("branch menu workspace", () => {
  it("lets an owner with no active branch read a branch they may open", async () => {
    getUser.mockResolvedValue(owner);
    resolveAccess.mockResolvedValue({
      branchId: "ueno",
      organizationContext: null,
    });
    const response = await read("?branchId=ueno");
    expect(response.status).toBe(200);
    expect(loadWorkspace).toHaveBeenCalledWith("ueno");
  });

  it("refuses a branch outside the person's access and reads nothing", async () => {
    getUser.mockResolvedValue(owner);
    resolveAccess.mockResolvedValue(null);
    expect((await read("?branchId=someone-else")).status).toBe(403);
    expect(loadWorkspace).not.toHaveBeenCalled();
  });

  it("refuses when no branch is named or active", async () => {
    getUser.mockResolvedValue(owner);
    expect((await read()).status).toBe(403);
    expect(resolveAccess).not.toHaveBeenCalled();
    expect(loadWorkspace).not.toHaveBeenCalled();
  });

  it("refuses a person whose company role has no menu access", async () => {
    getUser.mockResolvedValue({
      ...owner,
      organization: {
        role: "founder_full_control",
        permissionOverrides: { restaurant_settings: false },
      },
    });
    expect((await read("?branchId=ueno")).status).toBe(403);
    expect(loadWorkspace).not.toHaveBeenCalled();
  });

  it("refuses waiting staff who have no company role", async () => {
    getUser.mockResolvedValue({
      userId: "u2",
      restaurantId: "ueno",
      role: "server",
    });
    expect((await read("?branchId=ueno")).status).toBe(403);
    expect(loadWorkspace).not.toHaveBeenCalled();
  });

  it("refuses a visitor who is not signed in", async () => {
    getUser.mockResolvedValue(null);
    expect((await read("?branchId=ueno")).status).toBe(401);
    expect(resolveAccess).not.toHaveBeenCalled();
  });
});
