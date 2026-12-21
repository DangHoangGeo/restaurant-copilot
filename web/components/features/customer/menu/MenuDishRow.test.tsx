import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import type { FoodItem } from "@/shared/types/menu";
import {
  MenuDishRow,
  dishPriceSummary,
  dishRowDomId,
  houseLanguageName,
} from "./MenuDishRow";

jest.mock("next-intl", () => ({
  useTranslations:
    () => (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
}));
jest.mock("next/image", () => ({
  __esModule: true,
  default: (props: { onError?: () => void }) => (
    // eslint-disable-next-line @next/next/no-img-element -- test stand-in for next/image
    <img alt="" data-testid="dish-image" onError={props.onError} />
  ),
}));

const dish = (overrides: Partial<FoodItem> = {}): FoodItem => ({
  id: "11111111-1111-4111-8111-111111111111",
  name_en: "Beef pho",
  name_ja: "牛肉のフォー",
  name_vi: "Phở bò",
  price: 900,
  available: true,
  weekday_visibility: [1, 2, 3, 4, 5, 6, 7],
  position: 0,
  ...overrides,
});

function renderRow(item: FoodItem, onOpen = jest.fn()) {
  render(
    <ul>
      <MenuDishRow
        item={item}
        locale="ja"
        houseLocale="vi"
        currency="JPY"
        qtyInCart={0}
        onOpen={onOpen}
      />
    </ul>,
  );
  return screen.getByRole<HTMLButtonElement>("button");
}

describe("MenuDishRow", () => {
  it("offers an available dish even when its inventory count is 0", () => {
    const onOpen = jest.fn();
    const row = renderRow(dish({ stock_level: 0 }), onOpen);
    expect(row.disabled).toBe(false);
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledWith(
      expect.objectContaining({ id: dish().id }),
      dishRowDomId(dish().id),
    );
  });

  it("shows a dish the branch switched off as sold out in words", () => {
    const row = renderRow(dish({ available: false, stock_level: 20 }));
    expect(row.disabled).toBe(true);
    expect(screen.getByText("sold_out")).toBeInTheDocument();
  });

  it("puts the dish name, the house-language name and the yen price on one row", () => {
    renderRow(dish());
    expect(screen.getByText("牛肉のフォー")).toBeInTheDocument();
    expect(screen.getByText("Phở bò")).toHaveAttribute("lang", "vi");
    expect(screen.getByText("￥900")).toBeInTheDocument();
  });

  it("keeps the reserved image space when the photo fails", () => {
    const row = renderRow(dish({ image_url: "/missing.webp" }));
    fireEvent.error(screen.getByTestId("dish-image"));
    expect(screen.queryByTestId("dish-image")).toBeNull();
    expect(row.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(screen.getByText("牛肉のフォー")).toBeInTheDocument();
  });
});

describe("dish helpers", () => {
  it("shows the lowest size price as a starting price only when sizes differ", () => {
    const sizes = [
      { id: "m", size_key: "M", name_en: "Regular", price: 950, position: 0 },
      { id: "l", size_key: "L", name_en: "Large", price: 1150, position: 1 },
    ];
    expect(dishPriceSummary({ price: 950, menu_item_sizes: sizes })).toEqual({
      price: 950,
      varies: true,
    });
    expect(dishPriceSummary({ price: 900 })).toEqual({ price: 900, varies: false });
  });

  it("hides the house-language name when it repeats the guest's", () => {
    expect(houseLanguageName(dish(), "vi", "vi")).toBeNull();
    expect(houseLanguageName(dish({ name_vi: "牛肉のフォー" }), "ja", "vi")).toBeNull();
    expect(houseLanguageName(dish(), "en", "vi")).toBe("Phở bò");
    expect(houseLanguageName(dish(), "en", null)).toBeNull();
  });
});
