import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { SharedDishBranchesDialog } from "@/components/features/admin/control/shared-dish-branches-dialog";
import type { BranchDish } from "@/lib/menu/branch-dish";
import { BranchPriceDialog } from "./BranchPriceDialog";
import { DishPreviewDialog, type PreviewDish } from "./DishPreviewDialog";

// next-intl ships as ES modules, which this Jest setup does not load. Its own
// formatter still checks the real copy, plurals included.
jest.mock("next-intl", () => {
  const { IntlMessageFormat } = jest.requireActual("intl-messageformat");
  const messages = jest.requireActual("@/messages/en/owner/menu.json");
  return {
    useTranslations: (namespace: string) => {
      const group = namespace.replace(/^owner\.menu\.?/, "");
      return (key: string, values?: Record<string, string | number>) => {
        const path = [group, key].filter(Boolean).join(".").split(".");
        const text = path.reduce<unknown>(
          (value, part) =>
            (value as Record<string, unknown> | undefined)?.[part],
          messages,
        );
        if (typeof text !== "string") throw new Error(`missing copy: ${key}`);
        return new IntlMessageFormat(text, "en").format(values);
      };
    },
  };
});

const show = (node: React.ReactNode) => render(<>{node}</>);

const request = jest.fn();
beforeAll(() => {
  AbortSignal.timeout ??= () => new AbortController().signal;
});
beforeEach(() => {
  request.mockReset();
  global.fetch = request as unknown as typeof fetch;
});
const reply = (status: number, body: unknown = {}) => ({
  ok: status < 400,
  status,
  json: async () => body,
});
const menu = (dish: object) => ({ categories: [{ menu_items: [dish] }] });
const copy = (branchId: string, available = true) => ({
  branchId,
  menuItemId: `item-${branchId}`,
  available,
  price: 900,
  sizes: [],
});

describe("SharedDishBranchesDialog", () => {
  const open = () =>
    show(
      <SharedDishBranchesDialog
        dishName="Beef pho"
        branches={[
          { id: "ueno", name: "Ueno" },
          { id: "kanda", name: "Kanda" },
          { id: "new", name: "Ginza" },
        ]}
        copies={[copy("ueno"), copy("kanda")]}
        locale="en"
        onClose={jest.fn()}
      />,
    );

  it("changes only the branch the owner chose", async () => {
    request
      .mockResolvedValueOnce(reply(200))
      .mockResolvedValueOnce(
        reply(200, menu({ id: "item-kanda", available: false })),
      );
    open();
    expect(screen.getByRole("button", { name: "No changes" })).toBeDisabled();
    expect(
      screen.getByText("This branch does not have the dish yet"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Sell at Kanda" }));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save for 1 branch" }));
    expect(
      await screen.findByText("Now hidden from guests."),
    ).toBeInTheDocument();
    expect(
      request.mock.calls.every(([url]) =>
        String(url).includes("branchId=kanda"),
      ),
    ).toBe(true);
  });

  it("reports each branch on its own when one is refused", async () => {
    request
      .mockResolvedValueOnce(reply(200))
      .mockResolvedValueOnce(
        reply(200, menu({ id: "item-ueno", available: false })),
      )
      .mockResolvedValueOnce(reply(403));
    open();
    fireEvent.click(screen.getByRole("button", { name: "Hide at all" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Save for 2 branches" }),
    );
    expect(
      await screen.findByText(/do not have permission/),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Now hidden from guests.")).toHaveLength(1);
    // Kanda is still different from what the owner asked for.
    expect(
      screen.getByRole("button", { name: "Save for 1 branch" }),
    ).toBeEnabled();
  });
});

describe("BranchPriceDialog", () => {
  const dish: BranchDish = {
    id: "d1",
    name_en: "Beef pho",
    available: true,
    price: 1300,
    sizes: [],
    company_price: { price: 900, sizes: {} },
  };
  const open = (over: Partial<BranchDish> = {}) => {
    const onClose = jest.fn();
    show(
      <BranchPriceDialog
        dish={{ ...dish, ...over }}
        dishName="Beef pho"
        branch={{ id: "kanda", name: "Kanda" }}
        locale="en"
        onSaved={jest.fn()}
        onClose={onClose}
      />,
    );
    return onClose;
  };

  it("goes back to the company price and closes once confirmed", async () => {
    request
      .mockResolvedValueOnce(reply(200))
      .mockResolvedValueOnce(reply(200, menu({ ...dish, price: 900 })));
    const onClose = open();
    fireEvent.click(screen.getByRole("button", { name: "Use company price" }));
    fireEvent.click(screen.getByRole("button", { name: "Save price" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ price: 900 });
  });

  it("keeps the typed price when the save is not confirmed", async () => {
    request.mockRejectedValue(new TypeError("network"));
    const onClose = open();
    const field = screen.getByLabelText("Price (yen)");
    fireEvent.change(field, { target: { value: "１，０５０" } });
    fireEvent.click(screen.getByRole("button", { name: "Save price" }));
    expect(
      await screen.findByText(/Could not confirm this/),
    ).toBeInTheDocument();
    expect(field).toHaveValue("１，０５０");
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ price: 1050 });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("refuses an empty or negative price before sending", () => {
    open();
    for (const value of ["", "-5", "abc"]) {
      fireEvent.change(screen.getByLabelText("Price (yen)"), {
        target: { value },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save price" }));
      expect(
        screen.getByText("Enter a number of 0 or more."),
      ).toBeInTheDocument();
    }
    expect(request).not.toHaveBeenCalled();
  });

  it("prices each size and clears the branch mark with the base price", async () => {
    request.mockResolvedValue(reply(500));
    open({
      sizes: [{ size_key: "L", name_en: "Large", price: 1500, position: 1 }],
      company_price: { price: 900, sizes: { L: 1100 } },
    });
    fireEvent.click(screen.getByRole("button", { name: "Use company price" }));
    fireEvent.click(screen.getByRole("button", { name: "Save price" }));
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
      price: 900,
      sizes: [{ size_key: "L", name_en: "Large", position: 1, price: 1100 }],
    });
    await screen.findByText(/Could not confirm this/);
  });
});

describe("DishPreviewDialog", () => {
  const dish: PreviewDish = {
    name_en: "Beef pho",
    name_ja: "牛肉のフォー",
    name_vi: "Phở bò",
    description_en: "Slow broth",
    description_ja: null,
    description_vi: "Nước dùng ninh lâu",
    available: false,
    price: 900,
    sizes: [],
    toppings: [
      {
        name_en: "Egg",
        name_ja: "Egg",
        name_vi: "Trứng",
        price: 100,
        position: 0,
      },
    ],
  };

  it("opens in Japanese and names what guests would read in English", () => {
    show(
      <DishPreviewDialog dish={dish} branchName="Ueno" onClose={jest.fn()} />,
    );
    const guest = screen.getByTestId("guest-view");
    expect(guest).toHaveAttribute("lang", "ja");
    expect(within(guest).getByText("牛肉のフォー")).toBeInTheDocument();
    expect(within(guest).getByText("Slow broth")).toBeInTheDocument();
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(expect.arrayContaining(["Description", "Extra “Egg”"]));
    expect(screen.getByText(/guests cannot order it/)).toBeInTheDocument();
  });

  it("says when a language is complete", () => {
    show(
      <DishPreviewDialog dish={dish} branchName={null} onClose={jest.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Tiếng Việt" }));
    expect(
      screen.getByText("This dish has all its Tiếng Việt text."),
    ).toBeInTheDocument();
  });
});
