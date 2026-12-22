import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProfileClient } from "./ProfileClient";

const columns: string[] = [];
const profile = {
  id: "u1",
  email: "phuc@example.invalid",
  name: "Phúc",
  role: "server",
  restaurant_id: "r1",
  two_factor_enabled: false,
  created_at: "2026-12-01T00:00:00Z",
};
let refuse = false;

jest.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
jest.mock("@/components/features/profile/ProfileForm", () => ({
  ProfileForm: () => null,
}));
jest.mock("@/components/features/profile/PasswordChangeForm", () => ({
  PasswordChangeForm: () => null,
}));
jest.mock("@/components/features/profile/TwoFactorAuthForm", () => ({
  TwoFactorAuthForm: () => null,
}));
jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "u1" } }, error: null }),
    },
    from: (table: string) => ({
      select: (list: string) => {
        if (table === "users") columns.push(list);
        return {
          eq: () => ({
            single: async () =>
              refuse
                ? { data: null, error: { message: "permission denied" } }
                : {
                    data:
                      table === "users" ? profile : { id: "r1", name: "Ueno" },
                    error: null,
                  },
          }),
        };
      },
    }),
  }),
}));

describe("ProfileClient", () => {
  beforeEach(() => {
    columns.length = 0;
    refuse = false;
  });

  it("asks only for columns the database lets a signed-in person read", async () => {
    render(<ProfileClient />);
    await screen.findByText("profileInfo.roles.server · Ueno");
    const grants = readFileSync(
      join(process.cwd(), "../supabase/sql/10_branch_core/grants.sql"),
      "utf8",
    );
    const allowed = /GRANT SELECT \(([^)]+)\)\s+ON public\.users/
      .exec(grants)![1]
      .split(",")
      .map((name) => name.trim());
    for (const name of columns[0].split(",").map((part) => part.trim())) {
      expect(allowed).toContain(name);
    }
  });

  it("explains a failed load in the reader's language and can retry", async () => {
    refuse = true;
    render(<ProfileClient />);
    expect(await screen.findByRole("alert")).toHaveTextContent("failedToLoad");
    expect(screen.queryByText(/permission denied/)).toBeNull();
    refuse = false;
    fireEvent.click(screen.getByRole("button", { name: "retry" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
