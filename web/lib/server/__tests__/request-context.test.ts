/** @jest-environment node */

jest.mock("react", () => ({ cache: (fn: unknown) => fn }));
jest.mock("@/lib/supabase/server", () => ({ createClient: jest.fn() }));
jest.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: jest.fn() } }));

import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCachedUser } from "../request-context";
import { getMemberPermissionOverrides } from "../organizations/queries";
import { resolveOrgContext } from "../organizations/service";

function setup(data: unknown, error: unknown = null) {
  const query = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockResolvedValue({ data, error }),
    data,
    error,
  };
  const user = {
    id: "former-owner",
    app_metadata: { restaurant_id: "old-branch", role: "owner" },
  };
  jest.mocked(createClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: (table: string) => table === "platform_admins"
      ? { ...query, maybeSingle: async () => ({ data: null, error: null }) }
      : query,
  } as never);
  jest.mocked(supabaseAdmin.from).mockReturnValue({
    ...query,
    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
  } as never);
}

describe("live access is required even with a cached owner claim", () => {
  it("keeps identity without branch authority when the profile is no longer visible", async () => {
    setup([]);
    await expect(getCachedUser()).resolves.toMatchObject({
      userId: "former-owner", restaurantId: null, role: null, organization: null,
    });
  });

  it("denies a failed profile lookup", async () => {
    setup(null, new Error("offline"));
    await expect(getCachedUser()).resolves.toBeNull();
  });

  it("distinguishes a verified non-member from a failed membership lookup", async () => {
    setup(null);
    await expect(resolveOrgContext()).resolves.toBeNull();
    setup(null, new Error("offline"));
    await expect(resolveOrgContext()).rejects.toThrow("verify organization membership");
  });

  it("does not grant role defaults when permission overrides cannot be read", async () => {
    setup(null, new Error("offline"));
    await expect(getMemberPermissionOverrides("member")).rejects.toThrow("verify permission overrides");
  });
});
