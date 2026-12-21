"use client";
import React, { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { CartProvider, useCart } from "../CartContext";
import { CustomerDataProvider, useCustomerData } from "./CustomerDataContext";
import type { CartItem } from "../CartContext";
import type { RestaurantSettings } from "@/shared/types/customer";
import { CustomerFooter } from "./CustomerFooter";
import { FloatingCart } from "../FloatingCart";
import type { PlaceOrderResult } from "../FloatingCart";
import { Skeleton } from "@/components/ui/skeletons/skeleton";
import { buildCustomerPath } from "@/lib/customer-branch";
import { splitUnavailableCartItems } from "../unavailable-cart-items";
import { newSubmissionId, sendOrderRound } from "../order-submission";
import { requestFreshMenuData } from "@/hooks/useMenuData";
import {
  createCustomerBrandTheme,
  createCustomerThemeProperties,
} from "@/lib/utils/colors";

interface CustomerLayoutProps {
  children: React.ReactNode;
  locale: string;
  initialSettings?: RestaurantSettings | null;
}

function CustomerLayoutContent({ children, locale }: CustomerLayoutProps) {
  const t = useTranslations("customer.home.session_management");
  const tGuest = useTranslations("customer.menu.guest");
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const {
    totalCartItems,
    totalCartPrice,
    cart,
    clearCart,
    removeFromCart,
    getPendingSubmissionId,
    setPendingSubmissionId,
  } = useCart();
  const {
    restaurantSettings,
    sessionData,
    activeBranchCode,
    isLoading,
    error,
  } = useCustomerData();
  const customerTheme = createCustomerBrandTheme(
    restaurantSettings?.primaryColor,
  );
  const customerThemeProperties = createCustomerThemeProperties(
    customerTheme.primary,
  );
  const isMenuRoute = /\/menu(\/|$)/.test(pathname ?? "");

  const openHistory = useCallback(
    (extra?: Record<string, string>) => {
      const params = new URLSearchParams();
      if (sessionData.sessionId) params.set("sessionId", sessionData.sessionId);
      Object.entries(extra ?? {}).forEach(([key, value]) =>
        params.set(key, value),
      );
      router.push(
        buildCustomerPath({
          locale,
          path: "history",
          branchCode: activeBranchCode,
          searchParams: params,
        }),
      );
    },
    [activeBranchCode, locale, router, sessionData.sessionId],
  );

  // Sends the cart once. Resolves accepted only when the server recorded the
  // round; every other outcome keeps the cart and names what happened.
  const handlePlaceOrder = async (): Promise<PlaceOrderResult> => {
    if (!sessionData.sessionId) {
      return { accepted: false, notice: { kind: "no_session" } };
    }
    if (!restaurantSettings) {
      return { accepted: false, notice: { kind: "refused" } };
    }

    // Convert cart items to API format
    const orderItems = cart.map((cartItem: CartItem) => ({
      menuItemId: cartItem.itemId,
      quantity: cartItem.qty,
      notes: cartItem.notes || undefined,
      menu_item_size_id: cartItem.selectedSize?.id || undefined,
      topping_ids: cartItem.selectedToppings?.map((t) => t.id) || undefined,
    }));

    // One ID per deliberate send. It survives retries, an unconfirmed result
    // and a reload of this tab, and is replaced only once the server has
    // settled it.
    const submissionId = getPendingSubmissionId() ?? newSubmissionId();
    setPendingSubmissionId(submissionId);

    const outcome = await sendOrderRound(async () => {
      const response = await fetch("/api/v1/customer/orders/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: sessionData.sessionId,
          restaurantId: restaurantSettings.id,
          submissionId,
          items: orderItems,
        }),
      });
      return { status: response.status, body: await response.json().catch(() => null) };
    });

    switch (outcome.kind) {
      case "accepted": {
        setPendingSubmissionId(null);
        clearCart();
        openHistory({ sent: "1" });
        return { accepted: true };
      }
      case "unavailable": {
        // Some dishes sold out or left today's menu while the cart was open.
        // Nothing was sent: drop only those lines and let the guest check the
        // rest before sending again.
        const { removed, removedNames } = splitUnavailableCartItems(
          cart,
          outcome.itemIds,
          locale,
        );
        removed.forEach((line) => removeFromCart(line.uniqueId));
        requestFreshMenuData();
        void queryClient.invalidateQueries({ queryKey: ["menu"] });
        void queryClient.invalidateQueries({ queryKey: ["menu-item"] });
        return {
          accepted: false,
          notice: { kind: "unavailable", names: removedNames },
        };
      }
      case "closed":
        return { accepted: false, notice: { kind: "closed" } };
      case "changed":
        // An earlier attempt whose answer was lost did reach the kitchen,
        // with the cart as it was then. The next send starts a new round.
        setPendingSubmissionId(null);
        return { accepted: false, notice: { kind: "changed" } };
      case "unknown":
        // Keep the ID: sending again is answered with the recorded result.
        return { accepted: false, notice: { kind: "unknown" } };
      case "refused":
        return { accepted: false, notice: { kind: "refused" } };
    }
  };

  // Show loading skeleton if restaurant settings not loaded yet
  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
        <div className="container mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <Skeleton className="h-10 w-10 rounded-md" />
              <div>
                <Skeleton className="h-6 w-40" />
                <Skeleton className="h-4 w-24 mt-1" />
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <Skeleton className="h-9 w-9 rounded-full" />
              <Skeleton className="h-9 w-9 rounded-full" />
              <Skeleton className="h-9 w-20" />
            </div>
          </div>
        </div>
        <div className="container mx-auto px-4 py-8">
          <Skeleton className="h-8 w-48 mb-4" />
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {[...Array(8)].map((_, i) => (
              <Skeleton key={i} className="h-48 rounded-lg" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error || !restaurantSettings) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="text-center p-8">
          <h2 className="text-2xl font-bold text-red-600 mb-2">
            {t("restaurant_not_found")}
          </h2>
          <p className="text-slate-600 dark:text-slate-400">
            {error || t("restaurant_not_found_message")}
          </p>
        </div>
      </div>
    );
  }

  const companyName = restaurantSettings.companyName ?? restaurantSettings.name;
  const restaurantLabel =
    companyName && companyName !== restaurantSettings.name
      ? `${companyName} ${restaurantSettings.name}`
      : restaurantSettings.name;
  const tableNumber = sessionData.tableNumber;
  const placeLabel = tableNumber
    ? `${restaurantLabel} · ${tGuest("table", { table: tableNumber })}`
    : restaurantLabel;

  return (
    <div
      className="flex min-h-screen flex-col bg-[var(--customer-background)] dark:bg-slate-900"
      style={customerThemeProperties as React.CSSProperties}
    >
      <main className="flex-1">{children}</main>

      {isMenuRoute ? null : (
        <CustomerFooter restaurantSettings={restaurantSettings} />
      )}

      <FloatingCart
        count={totalCartItems}
        total={totalCartPrice}
        onPlaceOrder={handlePlaceOrder}
        onOpenHistory={sessionData.sessionId ? () => openHistory() : undefined}
        currency={restaurantSettings.currency}
        branchCode={activeBranchCode}
        restaurantId={restaurantSettings.id}
        placeLabel={placeLabel}
        canSend={Boolean(sessionData.sessionId)}
        houseLocale={restaurantSettings.defaultLocale}
        showOrderNotes={restaurantSettings.allowOrderNotes ?? true}
      />
    </div>
  );
}

// The cart is kept per branch and seating, so it survives a language change
// or reload in this tab but never follows the guest into another seating.
function ScopedCartProvider({ children }: { children: React.ReactNode }) {
  const { restaurantSettings, sessionData } = useCustomerData();
  return (
    <CartProvider
      restaurantId={restaurantSettings?.id}
      sessionId={sessionData.sessionId}
    >
      {children}
    </CartProvider>
  );
}

export function CustomerLayout({
  children,
  locale,
  initialSettings,
}: CustomerLayoutProps) {
  return (
    <CustomerDataProvider initialSettings={initialSettings}>
      <ScopedCartProvider>
        <CustomerLayoutContent locale={locale}>
          {children}
        </CustomerLayoutContent>
      </ScopedCartProvider>
    </CustomerDataProvider>
  );
}
