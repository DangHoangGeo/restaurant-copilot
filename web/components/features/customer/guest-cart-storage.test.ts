import type { CartItem } from "./CartContext";
import {
  guestOrderStorageKey,
  readGuestOrder,
  writeGuestOrder,
} from "./guest-cart-storage";

const RESTAURANT = "11111111-1111-4111-8111-111111111111";
const SEATING = "22222222-2222-4222-8222-222222222222";
const NEXT_SEATING = "33333333-3333-4333-8333-333333333333";
const SEND = "44444444-4444-4444-8444-444444444444";

const bowl: CartItem = {
  uniqueId: "pho_egg",
  itemId: "pho",
  name_en: "Pho",
  name_ja: "フォー",
  price: 1000,
  qty: 1,
  selectedToppings: [{ id: "egg", name_en: "Egg", price: 100 }],
};

beforeEach(() => window.sessionStorage.clear());

describe("guest order storage", () => {
  it("keeps the cart and the open send for the same seating", () => {
    writeGuestOrder(RESTAURANT, SEATING, { lines: [bowl], pendingSubmissionId: SEND });
    expect(readGuestOrder(RESTAURANT, SEATING)).toEqual({
      lines: [bowl],
      pendingSubmissionId: SEND,
    });
  });

  it("never hands one seating's order to the next party", () => {
    writeGuestOrder(RESTAURANT, SEATING, { lines: [bowl], pendingSubmissionId: SEND });
    expect(readGuestOrder(RESTAURANT, NEXT_SEATING)).toEqual({
      lines: [],
      pendingSubmissionId: null,
    });
  });

  it("keeps branches apart", () => {
    writeGuestOrder(RESTAURANT, SEATING, { lines: [bowl], pendingSubmissionId: null });
    expect(readGuestOrder("other-branch", SEATING).lines).toEqual([]);
  });

  it("forgets an order after twelve hours", () => {
    writeGuestOrder(RESTAURANT, SEATING, { lines: [bowl], pendingSubmissionId: SEND }, 0);
    expect(readGuestOrder(RESTAURANT, SEATING, 12 * 60 * 60 * 1000 + 1).lines).toEqual([]);
  });

  it("removes the record once nothing is left to keep", () => {
    writeGuestOrder(RESTAURANT, SEATING, { lines: [bowl], pendingSubmissionId: SEND });
    writeGuestOrder(RESTAURANT, SEATING, { lines: [], pendingSubmissionId: null });
    expect(window.sessionStorage.getItem(guestOrderStorageKey(RESTAURANT))).toBeNull();
  });

  it("keeps an open send even when the cart is empty", () => {
    writeGuestOrder(RESTAURANT, SEATING, { lines: [], pendingSubmissionId: SEND });
    expect(readGuestOrder(RESTAURANT, SEATING).pendingSubmissionId).toBe(SEND);
  });

  it("drops malformed lines and identities instead of trusting them", () => {
    window.sessionStorage.setItem(
      guestOrderStorageKey(RESTAURANT),
      JSON.stringify({
        v: 1,
        sessionId: SEATING,
        savedAt: Date.now(),
        lines: [bowl, { ...bowl, qty: 0 }, { ...bowl, price: "1" }, null],
        pendingSubmissionId: "not-a-uuid",
      }),
    );
    expect(readGuestOrder(RESTAURANT, SEATING)).toEqual({
      lines: [bowl],
      pendingSubmissionId: null,
    });
  });

  it("treats unreadable storage as an empty order", () => {
    window.sessionStorage.setItem(guestOrderStorageKey(RESTAURANT), "{");
    expect(readGuestOrder(RESTAURANT, SEATING).lines).toEqual([]);
  });

  it("stores nothing without a seating", () => {
    writeGuestOrder(RESTAURANT, "", { lines: [bowl], pendingSubmissionId: null });
    expect(window.sessionStorage.length).toBe(0);
  });
});
