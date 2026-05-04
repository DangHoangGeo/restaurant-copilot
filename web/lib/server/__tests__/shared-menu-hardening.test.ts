/** @jest-environment node */

jest.mock("@/lib/server/organizations/service", () => ({
  resolveOrgContext: jest.fn(),
}));

jest.mock("@/lib/server/authorization/service", () => ({
  buildAuthorizationService: jest.fn(),
  forbidden: jest.fn(
    (message: string) =>
      new Response(JSON.stringify({ error: message }), {
        status: 403,
        headers: { "content-type": "application/json" },
      }),
  ),
  requireOrgContext: jest.fn((ctx: unknown) =>
    ctx
      ? null
      : new Response(
          JSON.stringify({ error: "Missing organization context" }),
          {
            status: 401,
            headers: { "content-type": "application/json" },
          },
        ),
  ),
}));

jest.mock("@/lib/server/organizations/menu-inheritance", () => ({
  deleteInheritedBranchMenuItemCopies: jest.fn(),
  syncOrganizationSharedMenuToBranches: jest.fn(),
}));

jest.mock("@/lib/server/organizations/shared-menu", () => ({
  deleteOrganizationSharedMenuItem: jest.fn(),
  updateOrganizationSharedMenuItem: jest.fn(),
}));

jest.mock("@/lib/server/organizations/branch-menu", () => ({
  copyMenuToTargetBranch: jest.fn(),
}));

jest.mock("@/lib/server/customer-cache", () => ({
  invalidateCustomerPublicCache: jest.fn(),
}));

import { NextRequest } from "next/server";
import { DELETE as deleteSharedItem } from "@/app/api/v1/owner/organization/shared-menu/items/[itemId]/route";
import { POST as copyMenu } from "@/app/api/v1/owner/organization/menu/copy/route";
import { buildAuthorizationService } from "@/lib/server/authorization/service";
import { invalidateCustomerPublicCache } from "@/lib/server/customer-cache";
import {
  deleteInheritedBranchMenuItemCopies,
  syncOrganizationSharedMenuToBranches,
} from "@/lib/server/organizations/menu-inheritance";
import { copyMenuToTargetBranch } from "@/lib/server/organizations/branch-menu";
import { resolveOrgContext } from "@/lib/server/organizations/service";
import { deleteOrganizationSharedMenuItem } from "@/lib/server/organizations/shared-menu";

const ORG_ID = "99999999-9999-4999-8999-999999999999";
const SOURCE_BRANCH_ID = "11111111-1111-4111-8111-111111111111";
const TARGET_BRANCH_ID = "22222222-2222-4222-8222-222222222222";
const SHARED_ITEM_ID = "33333333-3333-4333-8333-333333333333";

const mockedResolveOrgContext = jest.mocked(resolveOrgContext);
const mockedBuildAuthorizationService = jest.mocked(buildAuthorizationService);
const mockedDeleteInheritedBranchMenuItemCopies = jest.mocked(
  deleteInheritedBranchMenuItemCopies,
);
const mockedSyncOrganizationSharedMenuToBranches = jest.mocked(
  syncOrganizationSharedMenuToBranches,
);
const mockedDeleteOrganizationSharedMenuItem = jest.mocked(
  deleteOrganizationSharedMenuItem,
);
const mockedCopyMenuToTargetBranch = jest.mocked(copyMenuToTargetBranch);
const mockedInvalidateCustomerPublicCache = jest.mocked(
  invalidateCustomerPublicCache,
);

function jsonRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("shared menu production hardening", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedResolveOrgContext.mockResolvedValue({
      organization: { id: ORG_ID },
      accessibleRestaurantIds: [SOURCE_BRANCH_ID, TARGET_BRANCH_ID],
    } as never);
    mockedBuildAuthorizationService.mockReturnValue({
      can: jest.fn(() => true),
      canManageMembers: jest.fn(() => true),
    } as never);
    mockedDeleteInheritedBranchMenuItemCopies.mockResolvedValue({
      affectedRestaurantIds: [TARGET_BRANCH_ID],
      deletedItems: 1,
      hiddenItems: 0,
    });
    mockedDeleteOrganizationSharedMenuItem.mockResolvedValue(true);
    mockedSyncOrganizationSharedMenuToBranches.mockResolvedValue(undefined);
    mockedCopyMenuToTargetBranch.mockResolvedValue({
      categoriesCopied: 1,
      itemsCopied: 2,
    });
    mockedInvalidateCustomerPublicCache.mockResolvedValue(undefined);
  });

  it("cleans inherited branch copies before deleting a shared item", async () => {
    const response = await deleteSharedItem(
      new NextRequest("http://localhost/api", { method: "DELETE" }),
      {
        params: Promise.resolve({ itemId: SHARED_ITEM_ID }),
      },
    );

    expect(response.status).toBe(200);
    expect(mockedDeleteInheritedBranchMenuItemCopies).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      organizationMenuItemId: SHARED_ITEM_ID,
    });
    expect(mockedDeleteOrganizationSharedMenuItem).toHaveBeenCalledWith(
      ORG_ID,
      SHARED_ITEM_ID,
    );
    expect(
      mockedDeleteInheritedBranchMenuItemCopies.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mockedDeleteOrganizationSharedMenuItem.mock.invocationCallOrder[0],
    );
    expect(mockedSyncOrganizationSharedMenuToBranches).toHaveBeenCalledWith({
      organizationId: ORG_ID,
    });
  });

  it("invalidates the target customer public cache after a menu copy succeeds", async () => {
    const response = await copyMenu(
      jsonRequest({
        source_restaurant_id: SOURCE_BRANCH_ID,
        target_restaurant_id: TARGET_BRANCH_ID,
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      categories_copied: 1,
      items_copied: 2,
    });
    expect(mockedInvalidateCustomerPublicCache).toHaveBeenCalledWith(
      TARGET_BRANCH_ID,
    );
  });

  it("invalidates the target customer public cache after a failed menu copy attempt", async () => {
    const consoleErrorSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    mockedCopyMenuToTargetBranch.mockRejectedValueOnce(
      new Error("copy failed after mutation"),
    );

    try {
      const response = await copyMenu(
        jsonRequest({
          source_restaurant_id: SOURCE_BRANCH_ID,
          target_restaurant_id: TARGET_BRANCH_ID,
        }),
      );

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "copy failed after mutation",
      });
      expect(mockedInvalidateCustomerPublicCache).toHaveBeenCalledWith(
        TARGET_BRANCH_ID,
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});
