import React from "react";
import { render, screen } from "@testing-library/react";
import type { FoodItem } from "@/shared/types/menu";
import { CompactFoodCard } from "./CompactFoodCard";

jest.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));
jest.mock("next/navigation", () => ({ useParams: () => ({}) }));
jest.mock("next/image", () => ({
  __esModule: true,
  default: (props: { alt: string }) => <span role="img" aria-label={props.alt} />,
}));
jest.mock("framer-motion", () => {
  const passthrough = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return { motion: new Proxy({}, { get: () => passthrough }) };
});

const dish = (overrides: Partial<FoodItem>): FoodItem => ({
  id: "11111111-1111-4111-8111-111111111111",
  name_en: "Pho",
  name_ja: "フォー",
  price: 900,
  available: true,
  weekday_visibility: [1, 2, 3, 4, 5, 6, 7],
  position: 0,
  ...overrides,
});

function renderCard(item: FoodItem) {
  render(
    <CompactFoodCard
      item={item}
      qtyInCart={0}
      onAdd={jest.fn()}
      onCardClick={jest.fn()}
      brandColor="#a0522d"
      locale="ja"
      canAddItems
    />,
  );
  return screen.getByRole<HTMLButtonElement>("button", { name: "food_card.add_to_cart フォー" });
}

describe("CompactFoodCard availability", () => {
  it("offers an available dish even when its inventory count is 0", () => {
    expect(renderCard(dish({ stock_level: 0 })).disabled).toBe(false);
    expect(screen.queryByText("food_card.out_of_stock")).toBeNull();
  });

  it("shows a dish the branch switched off as sold out", () => {
    expect(renderCard(dish({ available: false, stock_level: 20 })).disabled).toBe(true);
    expect(screen.queryByText("food_card.out_of_stock")).not.toBeNull();
  });
});
