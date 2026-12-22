"use client";

import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useLocale, useTranslations } from "next-intl";
import { formatPrice, getLocalizedText } from "@/lib/customerUtils";
import type { FoodItem, MenuItem, MenuItemSize, Topping } from "@/shared/types/menu";
import {
  appendBranchContext,
  getOrgIdentifierFromHost,
} from "@/lib/customer-branch";
import { useCart } from "./CartContext";
import type { CartItem } from "./CartContext";
import { ItemDetailModal } from "./menu/ItemDetailModal";
import styles from "./menu/guest-menu.module.css";

/** Why a send did not reach the kitchen, or may not have. */
export type GuestSendNotice =
  | { kind: "unavailable"; names: string[] }
  | { kind: "closed" }
  | { kind: "changed" }
  | { kind: "unknown" }
  | { kind: "refused" }
  | { kind: "no_session" };

export type PlaceOrderResult =
  | { accepted: true }
  | { accepted: false; notice: GuestSendNotice };

interface Props {
  count: number;
  total: number;
  /** Sends the cart once. Only the server's answer decides what is shown. */
  onPlaceOrder: () => Promise<PlaceOrderResult>;
  onOpenHistory?: () => void;
  currency?: string;
  branchCode?: string | null;
  restaurantId?: string;
  /** "Bếp Nhà Ueno · Table T3": where this order goes. */
  placeLabel: string;
  canSend: boolean;
  houseLocale?: string | null;
  showOrderNotes?: boolean;
}

const lineDomId = (index: number, part: string) => `cart-line-${index}-${part}`;

function nameOf(
  line: Pick<CartItem, "name_en" | "name_ja" | "name_vi">,
  locale: string,
): string {
  return getLocalizedText(
    {
      name_en: line.name_en,
      name_ja: line.name_ja ?? "",
      name_vi: line.name_vi ?? "",
    },
    locale,
  );
}

function optionNameOf(option: MenuItemSize | Topping, locale: string): string {
  return getLocalizedText(
    {
      name_en: option.name_en || "",
      name_ja: option.name_ja || "",
      name_vi: option.name_vi || "",
    },
    locale,
  );
}

export function FloatingCart({
  count,
  total,
  onPlaceOrder,
  onOpenHistory,
  currency,
  branchCode,
  restaurantId,
  placeLabel,
  canSend,
  houseLocale,
  showOrderNotes = true,
}: Props) {
  const locale = useLocale();
  const t = useTranslations("customer.cart.review");
  const tSession = useTranslations("customer.session");
  const tMenu = useTranslations("customer.menu");
  const {
    cart,
    updateQuantity,
    removeFromCart,
    replaceCartLine,
    restoredUnconfirmedSend,
    addCount,
  } = useCart();

  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [notice, setNotice] = useState<GuestSendNotice | null>(null);
  const [editing, setEditing] = useState<{
    line: CartItem;
    index: number;
    item: FoodItem;
  } | null>(null);
  const [editError, setEditError] = useState(false);

  const fp = (amount: number) => formatPrice(amount, currency, locale);

  // A short, visible acknowledgement on the dock after each add. It says
  // "added to cart" only; nothing has been sent.
  const [justAdded, setJustAdded] = useState(false);
  const seenAdds = useRef(addCount);
  useEffect(() => {
    if (addCount === seenAdds.current) return;
    seenAdds.current = addCount;
    setJustAdded(true);
    const timer = window.setTimeout(() => setJustAdded(false), 1800);
    return () => window.clearTimeout(timer);
  }, [addCount]);

  if (count === 0 && !restoredUnconfirmedSend && !open) return null;

  const openEditor = async (line: CartItem, index: number) => {
    setEditError(false);
    try {
      const params = new URLSearchParams();
      if (restaurantId) {
        params.set("restaurantId", restaurantId);
      } else {
        appendBranchContext(params, {
          branchCode,
          orgIdentifier: getOrgIdentifierFromHost(window.location.host),
        });
      }
      const response = await fetch(
        `/api/v1/customer/menu/items/${line.itemId}?${params.toString()}`,
      );
      const original: MenuItem | null = response.ok ? await response.json() : null;
      if (!original) throw new Error("item unavailable");
      setEditing({
        line,
        index,
        item: {
          id: original.id,
          name_en: original.name_en,
          name_ja: original.name_ja,
          name_vi: original.name_vi,
          description_en: original.description_en,
          description_ja: original.description_ja,
          description_vi: original.description_vi,
          price: original.price,
          image_url: original.image_url,
          available: original.available ?? true,
          weekday_visibility: original.weekday_visibility ?? [1, 2, 3, 4, 5, 6, 7],
          position: original.position ?? 0,
          menu_item_sizes: original.menu_item_sizes || [],
          toppings: original.toppings || [],
        },
      });
    } catch {
      setEditError(true);
    }
  };

  const removeLine = (line: CartItem, index: number) => {
    removeFromCart(line.uniqueId);
    setNotice(null);
    // Keep focus inside the list: the next line, else the last, else back.
    requestAnimationFrame(() => {
      const next =
        document.getElementById(lineDomId(index, "edit")) ??
        document.getElementById(lineDomId(index - 1, "edit")) ??
        document.getElementById("cart-review-back");
      next?.focus();
    });
  };

  const send = async () => {
    if (sendingRef.current || cart.length === 0) return;
    sendingRef.current = true;
    setSending(true);
    setNotice(null);
    try {
      const result = await onPlaceOrder();
      if (result.accepted) {
        setOpen(false);
      } else {
        setNotice(result.notice);
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const goToHistory = () => {
    setOpen(false);
    onOpenHistory?.();
  };

  const historyLink = onOpenHistory ? (
    <button type="button" className={styles.noticeLink} onClick={goToHistory}>
      {t("history_link")}
    </button>
  ) : null;

  const renderNotice = () => {
    if (notice) {
      const map: Record<GuestSendNotice["kind"], [string, string, boolean]> = {
        unavailable: [
          tSession("items_unavailable_title"),
          notice.kind === "unavailable" && notice.names.length
            ? tSession("items_unavailable_message", { items: notice.names.join(", ") })
            : tSession("items_unavailable_unknown"),
          false,
        ],
        closed: [tSession("order_closed_title"), tSession("order_closed_message"), false],
        changed: [
          tSession("earlier_order_received_title"),
          tSession("earlier_order_received_message"),
          true,
        ],
        unknown: [
          tSession("order_unconfirmed_title"),
          tSession("order_unconfirmed_message"),
          true,
        ],
        refused: [tSession("order_failed"), tSession("try_again_later"), false],
        no_session: [
          tSession("session_required"),
          tSession("session_required_message"),
          false,
        ],
      };
      const [title, body, withHistory] = map[notice.kind];
      return (
        <div className={styles.notice} role="alert">
          <strong className={styles.noticeTitle}>{title}</strong>
          {body}
          {withHistory ? <div>{historyLink}</div> : null}
        </div>
      );
    }
    if (restoredUnconfirmedSend) {
      return (
        <div className={styles.notice} role="status">
          <strong className={styles.noticeTitle}>{t("restored_title")}</strong>
          {t("restored_message")}
          <div>{historyLink}</div>
        </div>
      );
    }
    return null;
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (sendingRef.current) return;
        setOpen(next);
        if (!next) {
          setEditError(false);
        }
      }}
    >
      {count > 0 || restoredUnconfirmedSend ? (
        <div className={styles.dock} lang={locale}>
          <Dialog.Trigger asChild>
            <button
              type="button"
              id="cart-dock-button"
              className={styles.dockButton}
              data-bump={justAdded || undefined}
            >
              <span className={styles.primaryLabel}>
                {justAdded ? (
                  <>
                    <span className={styles.dockAdded} aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                      {t("added_flash")}
                    </span>
                    <span className={styles.visuallyHidden}>
                      {t("open_count", { count })}
                    </span>
                  </>
                ) : (
                  t("open_count", { count })
                )}
                {restoredUnconfirmedSend ? (
                  <span className={styles.dockFlag}>{t("dock_check")}</span>
                ) : null}
              </span>
              <span className={styles.primaryAmount}>{fp(total)}</span>
            </button>
          </Dialog.Trigger>
        </div>
      ) : null}

      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.sheet}
          lang={locale}
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => {
            if (sendingRef.current) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (sendingRef.current) event.preventDefault();
          }}
        >
          <span className={styles.grabber} aria-hidden="true" />
          <div className={styles.sheetHead}>
            <div>
              <Dialog.Title className={styles.sheetTitle}>{t("title")}</Dialog.Title>
              <span className={styles.sheetSub}>{placeLabel}</span>
            </div>
            <Dialog.Close
              className={styles.closeButton}
              aria-label={tMenu("dish.close")}
              disabled={sending}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Dialog.Close>
          </div>

          <div className={styles.sheetBody}>
            {cart.length === 0 ? (
              <p className={styles.footHint}>{t("empty")}</p>
            ) : (
              <ul className={styles.lines}>
                {cart.map((line, index) => {
                  const name = nameOf(line, locale);
                  const details: string[] = [];
                  if (line.selectedSize) {
                    details.push(optionNameOf(line.selectedSize, locale));
                  }
                  if (line.selectedToppings?.length) {
                    details.push(
                      "＋ " +
                        line.selectedToppings
                          .map((topping) => optionNameOf(topping, locale))
                          .join(", "),
                    );
                  }
                  return (
                    <li key={line.uniqueId} className={styles.line}>
                      <div className={styles.lineHead}>
                        <span className={styles.lineName}>
                          <span className={styles.lineQty}>{line.qty} ×</span>{" "}
                          {name}
                        </span>
                        <span className={styles.lineTotal}>
                          {fp(line.price * line.qty)}
                        </span>
                      </div>
                      {details.length ? (
                        <p className={styles.lineDetail}>{details.join(" · ")}</p>
                      ) : null}
                      {line.notes ? (
                        <p className={styles.lineNote}>{line.notes}</p>
                      ) : null}
                      <p className={styles.lineDetail}>
                        {t("each", { price: fp(line.price) })}
                      </p>
                      <div className={styles.lineControls}>
                        <div className={styles.stepper}>
                          <button
                            type="button"
                            className={styles.stepButton}
                            onClick={() =>
                              line.qty <= 1
                                ? removeLine(line, index)
                                : updateQuantity(line.uniqueId, line.qty - 1)
                            }
                            disabled={sending}
                            aria-label={t("decrease_label", { item: name })}
                          >
                            −
                          </button>
                          <span className={styles.stepValue}>{line.qty}</span>
                          <button
                            type="button"
                            className={styles.stepButton}
                            onClick={() => updateQuantity(line.uniqueId, line.qty + 1)}
                            disabled={sending || line.qty >= 50}
                            aria-label={t("increase_label", { item: name })}
                          >
                            ＋
                          </button>
                        </div>
                        <button
                          type="button"
                          id={lineDomId(index, "edit")}
                          className={styles.textButton}
                          onClick={() => void openEditor(line, index)}
                          disabled={sending}
                          aria-label={t("edit_label", { item: name })}
                        >
                          {t("edit")}
                        </button>
                        <button
                          type="button"
                          className={styles.removeButton}
                          onClick={() => removeLine(line, index)}
                          disabled={sending}
                          aria-label={t("remove_label", { item: name })}
                        >
                          {t("remove")}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {editError ? (
              <div className={styles.notice} role="alert">
                <strong className={styles.noticeTitle}>
                  {tMenu("item_load_error_title")}
                </strong>
                {tMenu("item_load_error_description")}
              </div>
            ) : null}

            {cart.length > 0 ? (
              <div className={styles.totalRow}>
                <span className={styles.totalLabel}>{t("subtotal")}</span>
                <span className={styles.totalAmount}>{fp(total)}</span>
              </div>
            ) : null}

            <div aria-live="polite">{renderNotice()}</div>
          </div>

          <div className={styles.sheetFoot}>
            {cart.length > 0 && canSend ? (
              <>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => void send()}
                  disabled={sending}
                  aria-busy={sending}
                >
                  <span className={styles.primaryLabel}>
                    {sending ? t("sending") : t("send")}
                  </span>
                  <span className={styles.primaryAmount}>{fp(total)}</span>
                </button>
                <p className={styles.footHint}>
                  {t("send_hint", { place: placeLabel })}
                </p>
              </>
            ) : cart.length > 0 ? (
              <p className={styles.footHint}>{t("need_table")}</p>
            ) : null}
            <Dialog.Close asChild>
              <button
                type="button"
                id="cart-review-back"
                className={styles.secondary}
                disabled={sending}
              >
                {t("back")}
              </button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>

      {editing ? (
        <ItemDetailModal
          isOpen
          onClose={() => setEditing(null)}
          item={editing.item}
          locale={locale}
          houseLocale={houseLocale}
          currency={currency}
          onAddToCart={(item, quantity, size, toppings, notes) => {
            replaceCartLine(
              editing.line.uniqueId,
              item,
              quantity,
              size,
              toppings,
              notes,
            );
            setNotice(null);
          }}
          canAddItems
          isEditMode
          showOrderNotes={showOrderNotes}
          initialQuantity={editing.line.qty}
          initialSelectedSize={editing.line.selectedSize ?? null}
          initialSelectedToppings={editing.line.selectedToppings}
          initialNotes={editing.line.notes ?? ""}
          returnFocusId={lineDomId(editing.index, "edit")}
        />
      ) : null}
    </Dialog.Root>
  );
}
