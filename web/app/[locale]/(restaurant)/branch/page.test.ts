/** @jest-environment node */
const getUserFromRequest = jest.fn();

jest.mock("next-intl/server", () => ({ setRequestLocale: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
jest.mock("@/lib/server/getUserFromRequest", () => ({
  getUserFromRequest: () => getUserFromRequest(),
}));

import BranchEntryPage from "./page";

const open = () =>
  BranchEntryPage({ params: Promise.resolve({ locale: "vi" }) });
const user = (role: string, organization: object | null = null) => ({
  restaurantId: "branch-1",
  role,
  organization,
});

describe("branch entry after sign-in", () => {
  it("sends signed-out people to sign-in", async () => {
    getUserFromRequest.mockResolvedValue(null);
    await expect(open()).rejects.toThrow("redirect:/vi/login");
  });

  it.each(["server", "chef", "cashier", "staff"])(
    "sends a %s without a company role to the order queue",
    async (role) => {
      getUserFromRequest.mockResolvedValue(user(role));
      await expect(open()).rejects.toThrow(/redirect:\/vi\/branch\/orders$/);
    },
  );

  it.each([
    ["owner", null],
    ["manager", null],
    ["manager", { role: "branch_general_manager" }],
  ])("sends a %s to their branch dashboard", async (role, organization) => {
    getUserFromRequest.mockResolvedValue(user(role as string, organization));
    await expect(open()).rejects.toThrow(/redirect:\/vi\/branch\/branch-1$/);
  });
});
