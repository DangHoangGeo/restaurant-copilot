import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import messages from "@/messages/vi/owner/setup.json";
import { ControlOnboardingContent } from "./control-onboarding-content";
import type { SetupCompany } from "./setup-form";

jest.mock("next-intl", () =>
  jest
    .requireActual<typeof import("@/i18n/testing")>("@/i18n/testing")
    .intlMock("vi", {
      common: jest.requireActual("@/messages/vi/common.json"),
      owner: {
        setup: jest.requireActual("@/messages/vi/owner/setup.json"),
        settings: jest.requireActual("@/messages/vi/owner/settings.json"),
      },
    }),
);
const mockRouter = { push: jest.fn(), refresh: jest.fn() };
jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("sonner", () => ({ toast: { info: jest.fn(), success: jest.fn() } }));

const KEY = "control_setup_org-1_v2";
const company: SetupCompany = {
  name: "Phở Hà Nội",
  country: "JP",
  timezone: "Asia/Tokyo",
  currency: "JPY",
  logo_url: null,
  brand_color: "#b65a2e",
  address: "",
  phone: "",
  email: "",
  description_en: "",
  description_ja: "",
  description_vi: "",
};
const restaurant = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Phở Hà Nội",
  subdomain: "pho-ha-noi",
  tax: 0.1,
  address: "Địa chỉ trên máy chủ",
};

type Answer = { status: number; body?: unknown } | Error;
let answers: Record<string, Answer[]>;
const fetchMock = jest.fn(async (url: string, _init?: RequestInit) => {
  const list = answers[url.split("/").pop() ?? ""] ?? [];
  const answer = list.length > 1 ? list.shift()! : list[0];
  if (!answer) throw new Error(`Unexpected request: ${url}`);
  if (answer instanceof Error) throw answer;
  return {
    status: answer.status,
    ok: answer.status < 400,
    json: async () => answer.body,
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/vi/control/onboarding");
  window.scrollTo = jest.fn();
  Element.prototype.scrollIntoView = jest.fn();
  answers = {
    "starter-branch": [{ status: 200, body: { restaurant } }],
    onboarding: [{ status: 200, body: { success: true } }],
  };
  global.fetch = fetchMock as unknown as typeof fetch;
});

const open = () =>
  render(
    <ControlOnboardingContent
      locale="vi"
      organizationId="org-1"
      publicAddress={null}
      company={company}
    />,
  );
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const heading = (step: keyof typeof messages.steps) =>
  screen.findByRole("heading", { name: messages.steps[step].title });
const posted = () =>
  fetchMock.mock.calls.filter(([url]) => url.endsWith("/onboarding"));

async function reachReview() {
  await heading("company");
  press(messages.actions.next);
  await heading("brand");
  press(messages.actions.next);
  await heading("branch");
  await screen.findByLabelText(messages.branch.name);
  press(messages.actions.next);
  await heading("review");
}

describe("owner setup", () => {
  it("finishes without AI, a category, a story or a logo", async () => {
    open();
    await reachReview();
    expect(
      screen.getByText(messages.review.headlineFromName),
    ).toBeInTheDocument();
    press(messages.actions.finish);
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith("/vi/control/overview"),
    );
    expect(
      fetchMock.mock.calls.some(([url]) => url.includes("ai-generate")),
    ).toBe(false);
    expect(
      JSON.parse(String(posted()[0][1]?.body)).primary_branch,
    ).toMatchObject({ hero_title_en: "Phở Hà Nội", tax: 0.1 });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("restores typed details after a reload instead of the server's values", async () => {
    const first = open();
    await heading("company");
    type(messages.company.name, "Phở Shibuya");
    press(messages.actions.next);
    press(messages.actions.next);
    type(messages.branch.name, "Shibuya");
    type(messages.branch.address, "Shibuya 1-1");
    // Closing the page before the pause that normally saves.
    act(() => void window.dispatchEvent(new Event("pagehide")));
    first.unmount();
    window.history.replaceState(null, "", "/vi/control/onboarding");

    open();
    await heading("branch");
    expect(await screen.findByLabelText(messages.branch.name)).toHaveValue(
      "Shibuya",
    );
    expect(screen.getByLabelText(messages.branch.address)).toHaveValue(
      "Shibuya 1-1",
    );
    expect(await screen.findByText(/CoOrder chỉ nhận khi/)).toBeInTheDocument();
  });

  it("returns to the previous step with the phone's Back button", async () => {
    open();
    await heading("company");
    press(messages.actions.next);
    await heading("brand");
    act(() => window.history.back());
    await heading("company");
  });

  it("explains a missing address at the field and moves focus there", async () => {
    answers["starter-branch"] = [
      { status: 200, body: { restaurant: { ...restaurant, address: null } } },
    ];
    open();
    await heading("company");
    press(messages.actions.next);
    press(messages.actions.next);
    const address = await screen.findByLabelText(messages.branch.address);
    expect(address).not.toHaveAttribute("aria-invalid");
    press(messages.actions.next);
    await waitFor(() => expect(address).toHaveFocus());
    expect(address).toHaveAccessibleDescription(
      messages.problems.branchAddress,
    );
  });

  it("loads the branch again after a failure and keeps what was typed", async () => {
    answers["starter-branch"] = [
      { status: 500 },
      { status: 200, body: { restaurant } },
    ];
    open();
    await heading("company");
    type(messages.company.name, "Phở Shibuya");
    press(messages.actions.next);
    press(messages.actions.next);
    expect(
      await screen.findByText(messages.branch.loadFailed),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: messages.actions.next }),
    ).toBeDisabled();
    press(messages.branch.retry);
    expect(await screen.findByLabelText(messages.branch.name)).toHaveValue(
      "Phở Hà Nội",
    );
    press(messages.actions.next);
    expect(await screen.findByText("Phở Shibuya")).toBeInTheDocument();
  });

  it.each([
    [{ status: 401 }, messages.failures.expired],
    [{ status: 403 }, messages.failures.denied],
    [{ status: 500 }, messages.failures.unconfirmed],
    [new Error("offline"), messages.failures.unconfirmed],
  ] as [Answer, string][])(
    "keeps the draft when finishing fails (%#)",
    async (answer, text) => {
      answers.onboarding = [
        answer,
        { status: 200, body: { success: true, alreadyCompleted: true } },
      ];
      open();
      await heading("company");
      type(messages.company.name, "Phở Shibuya");
      await reachReview();
      press(messages.actions.finish);
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(localStorage.getItem(KEY)).toContain("Phở Shibuya");
      const signIn = screen.queryByRole("link", {
        name: messages.failures.signIn,
      });
      if (text === messages.failures.expired)
        expect(signIn).toHaveAttribute("href", "/vi/login?reason=expired");
      else expect(signIn).toBeNull();
      press(messages.actions.finish);
      await waitFor(() => expect(mockRouter.push).toHaveBeenCalledTimes(1));
    },
  );

  it("adds a typed category and matches one it already knows", async () => {
    open();
    await heading("company");
    press(messages.actions.next);
    for (const name of ["Lẩu", "đồ uống"]) {
      type(messages.brand.addCategoryLabel, name);
      press(messages.brand.addCategory);
    }
    expect(
      screen.getByRole("button", { name: "Lẩu", pressed: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Đồ uống", pressed: true }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "đồ uống" })).toBeNull();
  });

  it("changes nothing until the owner uses an AI draft, one language at a time", async () => {
    answers["ai-generate"] = [
      {
        status: 200,
        body: { generated: false, hero_title_vi: "Mỗi ngày một bữa ăn ấm áp" },
      },
      {
        status: 200,
        body: {
          generated: true,
          hero_title_vi: "Phở nấu chậm",
          hero_title_ja: "ゆっくり煮たフォー",
        },
      },
    ];
    open();
    await heading("company");
    press(messages.actions.next);
    const ask = screen.getByRole("button", {
      name: messages.ai.ask,
      hidden: true,
    });
    expect(ask).toBeDisabled();
    type(/Câu chuyện của quán/, "Mẹ tôi nấu phở");
    fireEvent.click(ask);
    expect(await screen.findByText(messages.ai.failed)).toBeInTheDocument();
    fireEvent.click(ask);
    const draft = await screen.findByRole("group", {
      name: messages.ai.title,
      hidden: true,
    });
    expect(within(draft).getByText("Phở nấu chậm")).toBeInTheDocument();
    const headline = screen.getByLabelText(/Dòng tiêu đề/);
    expect(headline).toHaveValue("");
    fireEvent.click(
      within(draft).getByRole("button", {
        name: "Dùng lời Tiếng Việt",
        hidden: true,
      }),
    );
    expect(headline).toHaveValue("Phở nấu chậm");
    fireEvent.click(
      screen.getByRole("button", { name: "日本語", hidden: true }),
    );
    expect(screen.getByLabelText(/Dòng tiêu đề/)).toHaveValue("");
  });

  it("says so when this browser cannot keep the draft", async () => {
    const setItem = jest
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    open();
    await heading("company");
    type(messages.company.name, "Phở Shibuya");
    expect(await screen.findByText(messages.draft.off)).toBeInTheDocument();
    setItem.mockRestore();
  });
});
