/** @jest-environment node */
import { PATCH } from "./route";

const sync = jest.fn();
const update = jest.fn();
let allowed = true;

jest.mock("@/lib/server/organizations/service", () => ({
  resolveOrgContext: async () => ({ organization: { id: "org-1" } }),
}));
jest.mock("@/lib/server/authorization/service", () => ({
  requireOrgContext: () => null,
  buildAuthorizationService: () => ({ can: () => allowed }),
  forbidden: () => new Response("{}", { status: 403 }),
}));
jest.mock("@/lib/server/organizations/menu-inheritance", () => ({
  syncOrganizationSharedMenuToBranches: () => sync(),
  deleteInheritedBranchMenuItemCopies: jest.fn(),
}));
jest.mock("@/lib/server/organizations/shared-menu", () => ({
  updateOrganizationSharedMenuItem: (...args: unknown[]) => update(...args),
  deleteOrganizationSharedMenuItem: jest.fn(),
}));

const save = () =>
  PATCH(
    new Request("http://localhost/x", {
      method: "PATCH",
      body: JSON.stringify({ price: 1050 }),
    }),
    { params: Promise.resolve({ itemId: "dish-1" }) },
  );

beforeEach(() => {
  jest.clearAllMocks();
  allowed = true;
  update.mockResolvedValue({ id: "dish-1", price: 1050 });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("saving a shared dish", () => {
  it("succeeds once every branch is updated", async () => {
    sync.mockResolvedValue(undefined);
    expect((await save()).status).toBe(200);
  });

  it("does not look like success when the branches could not be updated", async () => {
    sync.mockRejectedValue(new Error("database detail"));
    const response = await save();
    const body = await response.json();
    expect(response.status).toBe(502);
    expect(body.code).toBe("branches_not_updated");
    expect(JSON.stringify(body)).not.toContain("database detail");
  });

  it("writes nothing without permission", async () => {
    allowed = false;
    expect((await save()).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
    expect(sync).not.toHaveBeenCalled();
  });
});
