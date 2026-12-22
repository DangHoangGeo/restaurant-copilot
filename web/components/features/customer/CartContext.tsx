// web/components/features/customer/CartContext.tsx
"use client";
import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { MenuItem, MenuItemSize, Topping } from "@/shared/types/customer";
import { readGuestOrder, writeGuestOrder } from "./guest-cart-storage";

export interface CartItem {
  uniqueId: string;
  itemId: string;
  name_en: string;
  name_ja?: string;
  name_vi?: string;
  price: number;
  qty: number;
  imageUrl?: string;
  description_en?: string;
  description_ja?: string;
  description_vi?: string;
  selectedSize?: MenuItemSize;
  selectedToppings?: Topping[];
  notes?: string;
}

export interface CartContextType {
  cart: CartItem[];
  addToCart: (
    item: MenuItem,
    quantity?: number,
    selectedSize?: MenuItemSize,
    selectedToppings?: Topping[],
    notes?: string,
  ) => void;
  /** Replaces one line in place, keeping its position in the cart. */
  replaceCartLine: (
    uniqueId: string,
    item: MenuItem,
    quantity: number,
    selectedSize?: MenuItemSize,
    selectedToppings?: Topping[],
    notes?: string,
  ) => string;
  updateQuantity: (uniqueId: string, qty: number) => void;
  getQuantityInCart: (uniqueId: string) => number;
  getQuantityByItemId: (itemId: string) => number;
  removeFromCart: (uniqueId: string) => void;
  totalCartItems: number;
  totalCartPrice: number;
  clearCart: () => void;
  /** The send identity kept until the server settles it, if any. */
  getPendingSubmissionId: () => string | null;
  setPendingSubmissionId: (submissionId: string | null) => void;
  /** True when this tab reloaded while a send was still unconfirmed. */
  restoredUnconfirmedSend: boolean;
  /** Increases each time the guest adds a dish, never on restore or edits. */
  addCount: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function cartLineId(
  itemId: string,
  selectedSize?: MenuItemSize,
  selectedToppings?: Topping[],
  notes?: string,
): string {
  const toppingIds = selectedToppings
    ?.map((t) => t.id)
    .sort()
    .join("_");
  return `${itemId}${selectedSize ? `_${selectedSize.id}` : ""}${
    toppingIds ? `_${toppingIds}` : ""
  }${notes ? `_${notes}` : ""}`;
}

/** Display price for one unit. The server recomputes it at send. */
export function cartUnitPrice(
  item: Pick<MenuItem, "price">,
  selectedSize?: MenuItemSize,
  selectedToppings?: Topping[],
): number {
  const base = selectedSize ? selectedSize.price : item.price;
  return (
    base + (selectedToppings ?? []).reduce((sum, t) => sum + t.price, 0)
  );
}

function buildLine(
  item: MenuItem,
  quantity: number,
  selectedSize?: MenuItemSize,
  selectedToppings?: Topping[],
  notes?: string,
): CartItem {
  const cleanNotes = notes?.trim() || undefined;
  return {
    uniqueId: cartLineId(item.id, selectedSize, selectedToppings, cleanNotes),
    itemId: item.id,
    name_en: item.name_en,
    name_ja: item.name_ja,
    name_vi: item.name_vi,
    price: cartUnitPrice(item, selectedSize, selectedToppings),
    qty: quantity,
    imageUrl: item.image_url || undefined,
    description_en: item.description_en || undefined,
    description_ja: item.description_ja || undefined,
    description_vi: item.description_vi || undefined,
    selectedSize,
    selectedToppings:
      selectedToppings && selectedToppings.length > 0
        ? selectedToppings
        : undefined,
    notes: cleanNotes,
  };
}

interface CartProviderProps {
  children: ReactNode;
  /** Branch and seating that scope the saved cart. */
  restaurantId?: string | null;
  sessionId?: string | null;
}

export function CartProvider({
  children,
  restaurantId,
  sessionId,
}: CartProviderProps) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [pendingSubmissionId, setPendingState] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const [restoredUnconfirmedSend, setRestoredUnconfirmedSend] = useState(false);
  const scope = restaurantId && sessionId ? `${restaurantId}:${sessionId}` : "";
  const [hydratedScope, setHydratedScope] = useState("");

  // Restore this seating's cart once per scope. A different seating starts
  // with no open send.
  useEffect(() => {
    if (!scope || !restaurantId || !sessionId) return;
    const stored = readGuestOrder(restaurantId, sessionId);
    setCart((current) => (current.length > 0 ? current : stored.lines));
    pendingRef.current = stored.pendingSubmissionId;
    setPendingState(stored.pendingSubmissionId);
    setRestoredUnconfirmedSend(Boolean(stored.pendingSubmissionId));
    setHydratedScope(scope);
  }, [scope, restaurantId, sessionId]);

  useEffect(() => {
    if (!scope || hydratedScope !== scope || !restaurantId || !sessionId) {
      return;
    }
    writeGuestOrder(restaurantId, sessionId, {
      lines: cart,
      pendingSubmissionId,
    });
  }, [cart, pendingSubmissionId, hydratedScope, scope, restaurantId, sessionId]);

  const setPendingSubmissionId = useCallback((value: string | null) => {
    pendingRef.current = value;
    setPendingState(value);
    if (value === null) setRestoredUnconfirmedSend(false);
  }, []);

  const getPendingSubmissionId = useCallback(() => pendingRef.current, []);

  const [addCount, setAddCount] = useState(0);
  const addToCart = useCallback(
    (
      item: MenuItem,
      quantity = 1,
      selectedSize?: MenuItemSize,
      selectedToppings?: Topping[],
      notes?: string,
    ) => {
      const line = buildLine(
        item,
        quantity,
        selectedSize,
        selectedToppings,
        notes,
      );
      setCart((prev) => {
        const existing = prev.find((ci) => ci.uniqueId === line.uniqueId);
        if (existing) {
          return prev.map((ci) =>
            ci.uniqueId === line.uniqueId
              ? { ...ci, qty: ci.qty + quantity }
              : ci,
          );
        }
        return [...prev, line];
      });
      setAddCount((n) => n + 1);
    },
    [],
  );

  const replaceCartLine = useCallback(
    (
      uniqueId: string,
      item: MenuItem,
      quantity: number,
      selectedSize?: MenuItemSize,
      selectedToppings?: Topping[],
      notes?: string,
    ): string => {
      const line = buildLine(
        item,
        quantity,
        selectedSize,
        selectedToppings,
        notes,
      );
      setCart((prev) => {
        const index = prev.findIndex((ci) => ci.uniqueId === uniqueId);
        if (index < 0) return [...prev, line];
        // If the edit now matches another line, merge into this position.
        const others = prev.filter(
          (ci, i) => i !== index && ci.uniqueId === line.uniqueId,
        );
        const merged = others.length
          ? { ...line, qty: line.qty + others.reduce((s, o) => s + o.qty, 0) }
          : line;
        return prev
          .map((ci, i) => (i === index ? merged : ci))
          .filter((ci, i) => i === index || ci.uniqueId !== line.uniqueId);
      });
      return line.uniqueId;
    },
    [],
  );

  const updateQuantity = useCallback((uniqueId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((c) => c.uniqueId !== uniqueId));
    } else {
      setCart((prev) =>
        prev.map((c) => (c.uniqueId === uniqueId ? { ...c, qty } : c)),
      );
    }
  }, []);

  const removeFromCart = useCallback((uniqueId: string) => {
    setCart((prev) => prev.filter((ci) => ci.uniqueId !== uniqueId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const value = useMemo<CartContextType>(() => {
    const getQuantityInCart = (uniqueId: string): number =>
      cart.find((ci) => ci.uniqueId === uniqueId)?.qty ?? 0;
    const getQuantityByItemId = (itemId: string): number =>
      cart
        .filter((ci) => ci.itemId === itemId)
        .reduce((sum, ci) => sum + ci.qty, 0);
    return {
      cart,
      addToCart,
      replaceCartLine,
      updateQuantity,
      getQuantityInCart,
      getQuantityByItemId,
      removeFromCart,
      totalCartItems: cart.reduce((sum, i) => sum + i.qty, 0),
      totalCartPrice: cart.reduce((sum, i) => sum + i.price * i.qty, 0),
      clearCart,
      getPendingSubmissionId,
      setPendingSubmissionId,
      restoredUnconfirmedSend,
      addCount,
    };
  }, [
    cart,
    addToCart,
    replaceCartLine,
    updateQuantity,
    removeFromCart,
    clearCart,
    getPendingSubmissionId,
    setPendingSubmissionId,
    restoredUnconfirmedSend,
    addCount,
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within a CartProvider");
  return ctx;
}
