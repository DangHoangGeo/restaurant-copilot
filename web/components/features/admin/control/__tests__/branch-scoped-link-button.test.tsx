import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BranchScopedLinkButton } from "../branch-scoped-link-button";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("next-intl", () => ({
  useLocale: () => "vi",
  useTranslations: () => (key: string, values?: { name?: string }) =>
    [key, values?.name].join(" "),
}));

const request = jest.fn();
const original = global.fetch;

beforeEach(() => {
  global.fetch = request;
});
afterEach(() => {
  global.fetch = original;
  jest.resetAllMocks();
});

it.each([
  ["denied", { ok: false }],
  [
    "stale response",
    { ok: true, json: async () => ({ success: true, restaurant_id: "kanda" }) },
  ],
  [
    "unconfirmed",
    { ok: true, json: async () => ({ success: false, restaurant_id: "ueno" }) },
  ],
  [
    "malformed response",
    {
      ok: true,
      json: async () => {
        throw new SyntaxError();
      },
    },
  ],
])(
  "keeps control open on %s and only enters a confirmed branch after retry",
  async (_, result) => {
    request
      .mockResolvedValueOnce(result)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, restaurant_id: "ueno" }),
      });
    render(<BranchScopedLinkButton restaurantId="ueno" name="Bếp Nhà Ueno" />);
    const button = screen.getByRole("button", { name: /operate Bếp Nhà Ueno/ });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("Bếp Nhà Ueno");
    expect(request).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /retry/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/vi/branch/ueno"));
    expect(request).toHaveBeenCalledWith(
      "/api/v1/owner/organization/active-branch",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ restaurant_id: "ueno" }),
      }),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  },
);
