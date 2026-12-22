import { render, screen } from "@testing-library/react";
import en from "@/messages/en/auth.json";
import { ApprovalStatus, type ApprovalState } from "./ApprovalStatus";

jest.mock("next-intl", () =>
  jest
    .requireActual<typeof import("@/i18n/testing")>("@/i18n/testing")
    .intlMock("en", {
      auth: jest.requireActual("@/messages/en/auth.json"),
    }),
);

const open = (state: ApprovalState, checkedAt?: number) =>
  render(
    <ApprovalStatus
      state={state}
      subdomain="pho-tokyo"
      checkedAt={checkedAt}
    />,
  );

test.each(["received", "pending"] as const)(
  "%s shows the current step and how to check",
  (state) => {
    open(state);
    expect(screen.getByRole("listitem", { current: "step" })).toHaveTextContent(
      en.pendingApproval.steps.review,
    );
    expect(
      screen.getByRole("link", { name: en.pendingApproval.checkStatus }),
    ).toHaveAttribute("href", "/en/login");
    expect(screen.getByText("pho-tokyo.coorder.ai")).toBeInTheDocument();
  },
);

test.each(["rejected", "suspended"] as const)(
  "%s offers support and no progress",
  (state) => {
    open(state);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: en.pendingApproval.contactSupport }),
    ).toHaveAttribute("href", "mailto:support@coorder.ai");
  },
);

test("shows when sign-in last read the status", () => {
  open("pending", Date.UTC(2026, 11, 22, 3, 0));
  expect(screen.getByRole("status")).toHaveTextContent(/Checked .*2026/);
});
