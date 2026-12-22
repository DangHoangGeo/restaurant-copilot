import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import messages from "@/messages/vi/auth.json";
import LoginPage from "./page";

jest.mock("next-intl", () =>
  jest
    .requireActual<typeof import("@/i18n/testing")>("@/i18n/testing")
    .intlMock("vi", {
      auth: jest.requireActual("@/messages/vi/auth.json"),
    }),
);
const mockReset = jest.fn();
let mockSolve: (token: string | null) => void = () => undefined;
jest.mock("react-google-recaptcha", () => {
  const { forwardRef, useImperativeHandle } =
    jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: forwardRef(function Widget(
      { onChange }: { onChange: (token: string | null) => void },
      ref,
    ) {
      useImperativeHandle(ref, () => ({ reset: mockReset }));
      mockSolve = onChange;
      return null;
    }),
  };
});
const mockPush = jest.fn();
let mockQuery = "";
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

const fetchMock = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  mockQuery = "";
  process.env.NEXT_PUBLIC_CAPTCHA_SITE_KEY = "test-site-key";
  global.fetch = fetchMock as unknown as typeof fetch;
});

const answer = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce({
    status,
    ok: status < 400,
    json: async () => body,
  });

function open() {
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "owner@example.invalid" },
  });
  fireEvent.change(screen.getByLabelText("Mật khẩu"), {
    target: { value: "wrong" },
  });
}
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

test("asks for the robot check instead of sending", () => {
  open();
  submit();
  expect(screen.getByRole("alert")).toHaveTextContent(messages.captchaRequired);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("explains a refusal in the page's language and asks for a new robot check", async () => {
  open();
  act(() => mockSolve("used-once"));
  answer(401, null);
  submit();
  expect(await screen.findByText(messages.error.login)).toBeInTheDocument();
  expect(mockReset).toHaveBeenCalledTimes(1);
  // The spent answer is gone, so a second press cannot send it again.
  submit();
  expect(await screen.findByText(messages.captchaRequired)).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("Email")).toHaveValue("owner@example.invalid");
});

test("continues to the second factor", async () => {
  open();
  act(() => mockSolve("ok"));
  answer(200, { twoFactorRequired: true, redirectUrl: "/vi/two-factor" });
  submit();
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/vi/two-factor"));
});

test("says why someone was sent back to sign in", () => {
  mockQuery = "reason=expired";
  open();
  expect(screen.getByRole("status")).toHaveTextContent(
    messages.session.expired,
  );
});
