import React from "react";
import { act, render } from "@testing-library/react";
import type { MenuItem } from "@/shared/types/menu";
import { CartProvider, useCart } from "./CartContext";
import type { CartContextType } from "./CartContext";
import { readGuestOrder, writeGuestOrder } from "./guest-cart-storage";

const RESTAURANT = "11111111-1111-4111-8111-111111111111";
const SEATING = "22222222-2222-4222-8222-222222222222";
const NEXT_SEATING = "33333333-3333-4333-8333-333333333333";
const SEND = "44444444-4444-4444-8444-444444444444";

const pho: MenuItem = {
  id: "pho",
  name_en: "Pho",
  name_ja: "フォー",
  price: 900,
  available: true,
  weekday_visibility: [1, 2, 3, 4, 5, 6, 7],
  position: 0,
};
const coffee: MenuItem = { ...pho, id: "coffee", name_en: "Coffee", price: 450 };
const egg = { id: "egg", name_en: "Egg", price: 100 };

let cart: CartContextType;
function Probe() {
  cart = useCart();
  return null;
}

function mount(sessionId: string | null) {
  return render(
    <CartProvider restaurantId={RESTAURANT} sessionId={sessionId}>
      <Probe />
    </CartProvider>,
  );
}

beforeEach(() => window.sessionStorage.clear());

describe("CartProvider", () => {
  it("prices a ¥900 bowl with a ¥100 egg at ¥1,000", () => {
    mount(SEATING);
    act(() => cart.addToCart(pho, 1, undefined, [egg]));
    expect(cart.totalCartPrice).toBe(1000);
  });

  it("restores the cart after a remount, as after a language change", () => {
    const first = mount(SEATING);
    act(() => cart.addToCart(pho, 2, undefined, [egg], "no onion"));
    first.unmount();

    mount(SEATING);
    expect(cart.cart).toHaveLength(1);
    expect(cart.cart[0]).toMatchObject({ qty: 2, notes: "no onion", price: 1000 });
    expect(cart.restoredUnconfirmedSend).toBe(false);
  });

  it("restores an unconfirmed send identity for the same seating only", () => {
    writeGuestOrder(RESTAURANT, SEATING, { lines: [], pendingSubmissionId: SEND });
    const view = mount(SEATING);
    expect(cart.getPendingSubmissionId()).toBe(SEND);
    expect(cart.restoredUnconfirmedSend).toBe(true);
    view.unmount();

    mount(NEXT_SEATING);
    expect(cart.getPendingSubmissionId()).toBeNull();
    expect(cart.restoredUnconfirmedSend).toBe(false);
  });

  it("clears the stored send once the server settles it", () => {
    mount(SEATING);
    act(() => cart.addToCart(pho));
    act(() => cart.setPendingSubmissionId(SEND));
    expect(readGuestOrder(RESTAURANT, SEATING).pendingSubmissionId).toBe(SEND);
    act(() => {
      cart.setPendingSubmissionId(null);
      cart.clearCart();
    });
    expect(readGuestOrder(RESTAURANT, SEATING)).toEqual({
      lines: [],
      pendingSubmissionId: null,
    });
  });

  it("does not save before a seating exists", () => {
    mount(null);
    act(() => cart.addToCart(pho));
    expect(window.sessionStorage.length).toBe(0);
  });

  it("edits a line in place and merges it with an identical line", () => {
    mount(SEATING);
    act(() => {
      cart.addToCart(pho, 1);
      cart.addToCart(coffee, 1);
      cart.addToCart(pho, 1, undefined, [egg]);
    });
    const plainPho = cart.cart[0].uniqueId;
    act(() => {
      cart.replaceCartLine(plainPho, pho, 3, undefined, [egg]);
    });
    expect(cart.cart.map((line) => [line.itemId, line.qty])).toEqual([
      ["pho", 4],
      ["coffee", 1],
    ]);
    expect(cart.totalCartPrice).toBe(4 * 1000 + 450);
  });
});
