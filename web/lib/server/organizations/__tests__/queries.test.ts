/** @jest-environment node */

jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(),
}));

jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: jest.fn(),
    rpc: jest.fn(),
  },
}));

import { listOrganizationEmployees } from "@/lib/server/organizations/queries";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const mockedFrom = jest.mocked(supabaseAdmin.from);
const mockedRpc = jest.mocked(supabaseAdmin.rpc);

function mockEmployeeRows(data: unknown[]) {
  const order = jest.fn().mockResolvedValue({ data, error: null });
  const inFilter = jest.fn(() => ({ order }));
  const select = jest.fn(() => ({ in: inFilter }));
  mockedFrom.mockReturnValue({ select } as never);
  return { select, inFilter, order };
}

describe("listOrganizationEmployees", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("keeps bank account numbers unrevealed in list payloads", async () => {
    mockEmployeeRows([
      {
        id: "employee-1",
        role: "server",
        user_id: "user-1",
        restaurant_id: "branch-1",
        is_active: true,
        created_at: "2026-05-01T00:00:00.000Z",
        restaurants: {
          id: "branch-1",
          name: "Shibuya",
          subdomain: "shibuya",
        },
        users: {
          id: "user-1",
          email: "staff@example.com",
          name: "Staff Member",
        },
        employee_private_profiles: {
          gender: null,
          phone: null,
          contact_email: null,
          address: null,
          facebook_url: null,
          bank_name: "Test Bank",
          bank_branch_name: "Main",
          bank_account_type: "ordinary",
          bank_account_number: "1234567890",
          bank_account_holder: "STAFF MEMBER",
          tax_social_number: null,
          insurance_number: null,
        },
      },
    ]);

    const employees = await listOrganizationEmployees(["branch-1"]);

    expect(mockedRpc).not.toHaveBeenCalled();
    expect(employees).toHaveLength(1);
    expect(employees[0].private_profile?.bank_account_number).toBeNull();
    expect(employees[0].private_profile?.bank_account_holder).toBe(
      "STAFF MEMBER",
    );
  });
});
