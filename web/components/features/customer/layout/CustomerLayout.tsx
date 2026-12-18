"use client";
import React, { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CartProvider, useCart } from "../CartContext";
import { CustomerDataProvider, useCustomerData } from "./CustomerDataContext";
import type { CartItem } from "../CartContext";
import type { RestaurantSettings } from "@/shared/types/customer";
import { CustomerFooter } from "./CustomerFooter";
import { FloatingCart } from "../FloatingCart";
//import { AIAssistant } from "./AIAssistant";
import { Skeleton } from "@/components/ui/skeletons/skeleton";
import { useToast } from "@/components/ui/use-toast";
import { buildCustomerPath } from "@/lib/customer-branch";
import { splitUnavailableCartItems } from "../unavailable-cart-items";
import { newSubmissionId, sendOrderRound } from "../order-submission";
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
  const tSession = useTranslations("customer.session");
  //const params = useParams();
  const router = useRouter();
  const { totalCartItems, totalCartPrice, cart, clearCart, removeFromCart } =
    useCart();
  const {
    restaurantSettings,
    sessionData,
    activeBranchCode,
    isLoading,
    error,
  } = useCustomerData();
  const { toast } = useToast();
  const pendingSubmissionId = useRef<string | null>(null);
  // A send belongs to one seating; a new seating starts with no open send.
  useEffect(() => {
    pendingSubmissionId.current = null;
  }, [sessionData.sessionId]);
  const customerTheme = createCustomerBrandTheme(
    restaurantSettings?.primaryColor,
  );
  const customerThemeProperties = createCustomerThemeProperties(
    customerTheme.primary,
  );

  //const [isAIOpen, setIsAIOpen] = useState(false);

  // Determine current context for AI Assistant
  //const currentContext = pathname.includes('/menu') ? 'menu': pathname.includes('/order') ? 'order' : 'menu';

  // Handle order placement. Resolves true once the kitchen has the order, so
  // the cart closes only then.
  const handlePlaceOrder = async (): Promise<boolean> => {
    if (!sessionData.sessionId) {
      toast({
        title: tSession("session_required"),
        description: tSession("session_required_message"),
        variant: "destructive",
      });
      return false;
    }
    if (!restaurantSettings) {
      toast({
        title: tSession("order_failed"),
        description: tSession("try_again_later"),
        variant: "destructive",
      });
      return false;
    }

    // Convert cart items to API format
    const orderItems = cart.map((cartItem: CartItem) => ({
      menuItemId: cartItem.itemId,
      quantity: cartItem.qty,
      notes: cartItem.notes || undefined,
      menu_item_size_id: cartItem.selectedSize?.id || undefined,
      topping_ids: cartItem.selectedToppings?.map((t) => t.id) || undefined,
    }));

    // One ID per deliberate send. It survives retries and an unconfirmed
    // result, and is replaced only once the server has settled it.
    const submissionId = pendingSubmissionId.current ?? newSubmissionId();
    pendingSubmissionId.current = submissionId;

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
        pendingSubmissionId.current = null;
        clearCart();
        const params = new URLSearchParams();
        params.set("sessionId", sessionData.sessionId);
        router.push(
          buildCustomerPath({
            locale,
            path: "history",
            branchCode: activeBranchCode,
            searchParams: params,
          }),
        );
        return true;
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
        toast({
          title: tSession("items_unavailable_title"),
          description: removedNames.length
            ? tSession("items_unavailable_message", {
                items: removedNames.join(", "),
              })
            : tSession("items_unavailable_unknown"),
          variant: "destructive",
        });
        return false;
      }
      case "closed":
        toast({
          title: tSession("order_closed_title"),
          description: tSession("order_closed_message"),
          variant: "destructive",
        });
        return false;
      case "changed":
        // An earlier attempt whose answer was lost did reach the kitchen,
        // with the cart as it was then. The next send starts a new round.
        pendingSubmissionId.current = null;
        toast({
          title: tSession("earlier_order_received_title"),
          description: tSession("earlier_order_received_message"),
          variant: "destructive",
        });
        return false;
      case "unknown":
        toast({
          title: tSession("order_unconfirmed_title"),
          description: tSession("order_unconfirmed_message"),
          variant: "destructive",
        });
        return false;
      case "refused":
        toast({
          title: tSession("order_failed"),
          description: tSession("try_again_later"),
          variant: "destructive",
        });
        return false;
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

  return (
    <div
      className="flex min-h-screen flex-col bg-[var(--customer-background)] dark:bg-slate-900"
      style={customerThemeProperties as React.CSSProperties}
    >
      <main className="flex-1">{children}</main>

      <CustomerFooter restaurantSettings={restaurantSettings} />

      {totalCartItems > 0 && (
        <FloatingCart
          count={totalCartItems}
          total={totalCartPrice}
          onPlaceOrder={handlePlaceOrder}
          brandColor={customerTheme.primary}
          currency={restaurantSettings.currency}
          branchCode={activeBranchCode}
          restaurantId={restaurantSettings.id}
        />
      )}
      {/**  AI Assistant Component 
      <AIAssistant
        isOpen={isAIOpen}
        onToggle={() => setIsAIOpen(!isAIOpen)}
        restaurantName={restaurantSettings.name}
        currentContext={currentContext as 'menu' | 'cart' | 'order'}
      />*/}
    </div>
  );
}

export function CustomerLayout({
  children,
  locale,
  initialSettings,
}: CustomerLayoutProps) {
  return (
    <CustomerDataProvider initialSettings={initialSettings}>
      <CartProvider>
        <CustomerLayoutContent locale={locale}>
          {children}
        </CustomerLayoutContent>
      </CartProvider>
    </CustomerDataProvider>
  );
}
