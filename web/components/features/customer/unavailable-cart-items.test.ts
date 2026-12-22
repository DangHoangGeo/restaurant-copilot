import type { CartItem } from "./CartContext";
import {
  readUnavailableItemIds,
  splitUnavailableCartItems,
} from "./unavailable-cart-items";

jest.mock("next/navigation", () => ({ useParams: () => ({}) }));

const ramen = "11111111-1111-4111-8111-111111111111";
const gyoza = "22222222-2222-4222-8222-222222222222";

function line(itemId: string, uniqueId: string, qty = 1): CartItem {
  return {
    uniqueId,
    itemId,
    name_en: itemId === ramen ? "Ramen" : "Gyoza",
    name_ja: itemId === ramen ? "ラーメン" : "餃子",
    name_vi: itemId === ramen ? "Mì ramen" : "Há cảo",
    price: 900,
    qty,
  };
}

describe("splitUnavailableCartItems", () => {
  it("drops every variant of a refused dish and keeps the rest as it was", () => {
    const cart = [line(ramen, "ramen-large", 2), line(gyoza, "gyoza", 3), line(ramen, "ramen-egg")];

    const result = splitUnavailableCartItems(cart, [ramen], "ja");

    expect(result.remaining).toEqual([line(gyoza, "gyoza", 3)]);
    expect(result.removed.map((item) => item.uniqueId)).toEqual(["ramen-large", "ramen-egg"]);
    expect(result.removedNames).toEqual(["ラーメン"]);
  });

  it("keeps the cart when the refused dish is no longer in it", () => {
    const cart = [line(gyoza, "gyoza")];
    expect(splitUnavailableCartItems(cart, [ramen], "vi")).toEqual({
      remaining: cart,
      removed: [],
      removedNames: [],
    });
  });
});

describe("readUnavailableItemIds", () => {
  it("reads only the refused-dish response", () => {
    expect(
      readUnavailableItemIds(409, { code: "ITEMS_UNAVAILABLE", unavailableItemIds: [ramen, 7] }),
    ).toEqual([ramen]);
    expect(readUnavailableItemIds(500, { code: "ITEMS_UNAVAILABLE", unavailableItemIds: [ramen] })).toBeNull();
    expect(readUnavailableItemIds(409, { error: "conflict" })).toBeNull();
    expect(readUnavailableItemIds(409, null)).toBeNull();
  });
});
