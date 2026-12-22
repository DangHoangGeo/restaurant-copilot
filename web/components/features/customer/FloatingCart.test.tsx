import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MenuItem } from "@/shared/types/menu";
import { CartProvider, useCart } from "./CartContext";
import type { CartContextType } from "./CartContext";
import { FloatingCart } from "./FloatingCart";
import type { PlaceOrderResult } from "./FloatingCart";
import { ItemDetailModal } from "./menu/ItemDetailModal";
import { writeGuestOrder } from "./guest-cart-storage";

jest.mock("next-intl", () => ({
  useLocale: () => "ja",
  useTranslations:
    (namespace: string) => (key: string, values?: Record<string, unknown>) =>
      values ? `${namespace}.${key} ${JSON.stringify(values)}` : `${namespace}.${key}`,
}));
jest.mock("next/image", () => ({
  __esModule: true,
  default: () => <span />,
}));

const RESTAURANT = "11111111-1111-4111-8111-111111111111";
const SEATING = "22222222-2222-4222-8222-222222222222";
const SEND = "44444444-4444-4444-8444-444444444444";

const pho: MenuItem = {
  id: "pho",
  name_en: "Beef pho",
  name_ja: "牛肉のフォー",
  price: 900,
  available: true,
  weekday_visibility: [1, 2, 3, 4, 5, 6, 7],
  position: 0,
  toppings: [{ id: "egg", name_en: "Egg", name_ja: "卵", price: 100, position: 0 }],
  menu_item_sizes: [],
};

let cart: CartContextType;
function Probe() {
  cart = useCart();
  return null;
}

function Harness({
  onPlaceOrder,
}: {
  onPlaceOrder: () => Promise<PlaceOrderResult>;
}) {
  const { totalCartItems, totalCartPrice } = useCart();
  return (
    <FloatingCart
      count={totalCartItems}
      total={totalCartPrice}
      onPlaceOrder={onPlaceOrder}
      onOpenHistory={jest.fn()}
      currency="JPY"
      restaurantId={RESTAURANT}
      placeLabel="Bếp Nhà Ueno · Table T3"
      canSend
    />
  );
}

function mount(onPlaceOrder: () => Promise<PlaceOrderResult>) {
  return render(
    <CartProvider restaurantId={RESTAURANT} sessionId={SEATING}>
      <Probe />
      <Harness onPlaceOrder={onPlaceOrder} />
    </CartProvider>,
  );
}

beforeEach(() => window.sessionStorage.clear());

describe("dish sheet", () => {
  it("shows the price change before adding, and adds a ¥1,000 bowl locally", () => {
    const onAdd = jest.fn();
    render(
      <ItemDetailModal
        isOpen
        onClose={jest.fn()}
        item={pho}
        locale="ja"
        currency="JPY"
        onAddToCart={onAdd}
      />,
    );
    const add = () =>
      screen.getByRole("button", { name: /customer\.menu\.dish\.add/ });
    expect(add()).toHaveTextContent("￥900");
    fireEvent.click(screen.getByRole("checkbox", { name: /卵/ }));
    expect(add()).toHaveTextContent("￥1,000");
    fireEvent.click(screen.getByRole("button", { name: "customer.menu.dish.increase" }));
    expect(add()).toHaveTextContent("￥2,000");
    expect(screen.getByText("customer.menu.dish.not_sent_yet")).toBeInTheDocument();
    fireEvent.click(add());
    expect(onAdd).toHaveBeenCalledWith(
      pho,
      2,
      undefined,
      [expect.objectContaining({ id: "egg" })],
      "",
    );
  });

  it("offers no add button without a table seating", () => {
    render(
      <ItemDetailModal
        isOpen
        onClose={jest.fn()}
        item={pho}
        locale="ja"
        onAddToCart={jest.fn()}
        canAddItems={false}
      />,
    );
    expect(screen.queryByRole("button", { name: /dish\.add/ })).toBeNull();
    expect(screen.getByText("customer.menu.dish.need_table")).toBeInTheDocument();
  });
});

describe("cart review", () => {
  it("shows where the order goes and every line before one deliberate send", async () => {
    let resolve: (value: PlaceOrderResult) => void = () => undefined;
    const onPlaceOrder = jest.fn(
      () => new Promise<PlaceOrderResult>((done) => (resolve = done)),
    );
    mount(onPlaceOrder);
    act(() => cart.addToCart(pho, 2, undefined, [pho.toppings![0]], "パクチー抜き"));

    fireEvent.click(screen.getByRole("button", { name: /review\.open_count/ }));
    expect(screen.getByText("Bếp Nhà Ueno · Table T3")).toBeInTheDocument();
    expect(screen.getByText("牛肉のフォー")).toBeInTheDocument();
    expect(screen.getByText("＋ 卵")).toBeInTheDocument();
    expect(screen.getByText("パクチー抜き")).toBeInTheDocument();

    const send = screen.getByRole("button", { name: /review\.send ￥2,000/ });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(onPlaceOrder).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(send).toHaveAttribute("aria-busy", "true"));

    await act(async () => resolve({ accepted: false, notice: { kind: "unknown" } }));
    expect(screen.getByRole("alert")).toHaveTextContent("order_unconfirmed_title");
    expect(screen.getByRole("button", { name: /history_link/ })).toBeInTheDocument();
    expect(cart.cart).toHaveLength(1);
  });

  it("names refused dishes and keeps the sheet open", async () => {
    mount(async () => ({
      accepted: false,
      notice: { kind: "unavailable", names: ["牛肉のフォー"] },
    }));
    act(() => cart.addToCart(pho));
    fireEvent.click(screen.getByRole("button", { name: /review\.open_count/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /review\.send/ }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      'items_unavailable_message {"items":"牛肉のフォー"}',
    );
  });

  it("closes only after the server accepted the round", async () => {
    mount(async () => ({ accepted: true }));
    act(() => cart.addToCart(pho));
    fireEvent.click(screen.getByRole("button", { name: /review\.open_count/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /review\.send/ }));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("after a reload with an unconfirmed send, points to order history first", () => {
    writeGuestOrder(RESTAURANT, SEATING, {
      lines: [
        {
          uniqueId: "pho",
          itemId: "pho",
          name_en: "Beef pho",
          name_ja: "牛肉のフォー",
          price: 900,
          qty: 1,
        },
      ],
      pendingSubmissionId: SEND,
    });
    mount(async () => ({ accepted: true }));
    const dock = screen.getByRole("button", { name: /review\.open_count/ });
    expect(dock).toHaveTextContent("dock_check");
    // Restoring a cart is not an add: no acknowledgement on the dock.
    expect(dock).not.toHaveTextContent("added_flash");
    fireEvent.click(dock);
    expect(screen.getByRole("status")).toHaveTextContent("restored_title");
  });

  it("acknowledges each add on the dock for a moment, keeping its name", () => {
    jest.useFakeTimers();
    try {
      mount(async () => ({ accepted: true }));
      act(() => cart.addToCart(pho));
      const dock = screen.getByRole("button", { name: /review\.open_count/ });
      expect(dock).toHaveTextContent("review.added_flash");
      expect(dock).toHaveAttribute("data-bump", "true");
      act(() => {
        jest.advanceTimersByTime(1900);
      });
      expect(dock).not.toHaveTextContent("added_flash");
      expect(dock).not.toHaveAttribute("data-bump");
    } finally {
      jest.useRealTimers();
    }
  });
});
