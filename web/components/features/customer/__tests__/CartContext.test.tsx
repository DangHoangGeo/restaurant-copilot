import { renderHook, act } from "@testing-library/react";
import { CartProvider, useCart } from "../CartContext";
import React from "react";

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <CartProvider>{children}</CartProvider>
);

describe("CartContext", () => {
  const mockItem = {
    id: "item-1",
    name_en: "Test Item",
    price: 100,
    image_url: "test.jpg",
    description_en: "Test Description",
  } as any;

  it("should add items to cart", () => {
    const { result } = renderHook(() => useCart(), { wrapper });

    act(() => {
      result.current.addToCart(mockItem, 1);
    });

    expect(result.current.cart).toHaveLength(1);
    expect(result.current.cart[0].itemId).toBe("item-1");
    expect(result.current.totalCartItems).toBe(1);
    expect(result.current.totalCartPrice).toBe(100);
  });

  it("should calculate quantity by item id correctly", () => {
    const { result } = renderHook(() => useCart(), { wrapper });

    act(() => {
      result.current.addToCart(mockItem, 2);
      result.current.addToCart(
        { ...mockItem, id: "item-2", price: 50 },
        1
      );
    });

    expect(result.current.getQuantityByItemId("item-1")).toBe(2);
    expect(result.current.getQuantityByItemId("item-2")).toBe(1);
    expect(result.current.getQuantityByItemId("non-existent")).toBe(0);
  });

  it("should handle sizes and toppings in uniqueId", () => {
    const { result } = renderHook(() => useCart(), { wrapper });

    const size = { id: "small", name_en: "Small", price: 80 } as any;
    const topping = { id: "extra-cheese", name_en: "Extra Cheese", price: 20 } as any;

    act(() => {
      result.current.addToCart(mockItem, 1, size, [topping]);
    });

    expect(result.current.cart).toHaveLength(1);
    expect(result.current.cart[0].price).toBe(100); // 80 (size) + 20 (topping)
    expect(result.current.totalCartPrice).toBe(100);
    expect(result.current.getQuantityByItemId("item-1")).toBe(1);
  });

  it("should update quantity", () => {
    const { result } = renderHook(() => useCart(), { wrapper });

    act(() => {
      result.current.addToCart(mockItem, 1);
    });

    const uniqueId = result.current.cart[0].uniqueId;

    act(() => {
      result.current.updateQuantity(uniqueId, 5);
    });

    expect(result.current.cart[0].qty).toBe(5);
    expect(result.current.totalCartItems).toBe(5);
    expect(result.current.getQuantityByItemId("item-1")).toBe(5);
  });

  it("should remove item when quantity is set to 0", () => {
    const { result } = renderHook(() => useCart(), { wrapper });

    act(() => {
      result.current.addToCart(mockItem, 1);
    });

    const uniqueId = result.current.cart[0].uniqueId;

    act(() => {
      result.current.updateQuantity(uniqueId, 0);
    });

    expect(result.current.cart).toHaveLength(0);
    expect(result.current.getQuantityByItemId("item-1")).toBe(0);
  });

  it("should clear cart", () => {
    const { result } = renderHook(() => useCart(), { wrapper });

    act(() => {
      result.current.addToCart(mockItem, 1);
      result.current.clearCart();
    });

    expect(result.current.cart).toHaveLength(0);
    expect(result.current.totalCartItems).toBe(0);
  });
});
