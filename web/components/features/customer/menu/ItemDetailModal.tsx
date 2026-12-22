"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { formatPrice, getLocalizedText } from "@/lib/customerUtils";
import type { FoodItem, MenuItemSize, Topping } from "@/shared/types/menu";
import { cartUnitPrice } from "../CartContext";
import { houseLanguageName, localizedName } from "./MenuDishRow";
import styles from "./guest-menu.module.css";

export const MAX_DISH_QUANTITY = 50;

interface ItemDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: FoodItem | null;
  locale: string;
  houseLocale?: string | null;
  currency?: string;
  onAddToCart: (
    item: FoodItem,
    quantity: number,
    selectedSize?: MenuItemSize,
    selectedToppings?: Topping[],
    notes?: string,
  ) => void;
  canAddItems?: boolean;
  initialQuantity?: number;
  initialSelectedSize?: MenuItemSize | null;
  initialSelectedToppings?: Topping[];
  initialNotes?: string;
  isEditMode?: boolean;
  showOrderNotes?: boolean;
  /** Element to focus when the sheet closes, so the guest keeps their place. */
  returnFocusId?: string | null;
  /** True while fresh options are being checked. */
  optionsLoading?: boolean;
}

function sortedSizes(item: FoodItem | null): MenuItemSize[] {
  return [...(item?.menu_item_sizes ?? [])].sort(
    (a, b) => a.position - b.position,
  );
}

function sortedToppings(item: FoodItem | null): Topping[] {
  return [...(item?.toppings ?? [])].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
}

export function ItemDetailModal({
  isOpen,
  onClose,
  item,
  locale,
  houseLocale,
  currency,
  onAddToCart,
  canAddItems = true,
  initialQuantity = 1,
  initialSelectedSize = null,
  initialSelectedToppings,
  initialNotes = "",
  isEditMode = false,
  showOrderNotes = true,
  returnFocusId,
  optionsLoading = false,
}: ItemDetailModalProps) {
  const t = useTranslations("customer.menu.dish");
  const fieldId = useId();
  const fp = (amount: number) => formatPrice(amount, currency, locale);

  const sizes = useMemo(() => sortedSizes(item), [item]);
  const toppings = useMemo(() => sortedToppings(item), [item]);

  const [quantity, setQuantity] = useState(initialQuantity);
  const [sizeId, setSizeId] = useState<string | null>(null);
  const [toppingIds, setToppingIds] = useState<string[]>([]);
  const [notes, setNotes] = useState(initialNotes);
  const [imageFailed, setImageFailed] = useState(false);

  // Start from the guest's earlier choices when editing, otherwise from the
  // first size (the base size by convention) and no toppings.
  const itemId = item?.id;
  useEffect(() => {
    if (!isOpen || !itemId) return;
    setQuantity(initialQuantity);
    setNotes(initialNotes);
    setToppingIds(
      (initialSelectedToppings ?? []).map((tp) => tp.id ?? "").filter(Boolean),
    );
    setSizeId(initialSelectedSize?.id ?? null);
    setImageFailed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, itemId]);

  // Fresh options can arrive after the sheet opens: keep a valid choice.
  const selectedSize =
    sizes.find((size) => size.id === sizeId) ?? sizes[0] ?? undefined;
  const selectedToppings = toppings.filter(
    (tp) => tp.id !== undefined && toppingIds.includes(tp.id),
  );

  if (!item) return null;

  const name = localizedName(item, locale);
  const house = houseLanguageName(item, locale, houseLocale);
  const description = getLocalizedText(
    {
      name_en: item.description_en || "",
      name_ja: item.description_ja || "",
      name_vi: item.description_vi || "",
    },
    locale,
  );
  const unitPrice = cartUnitPrice(item, selectedSize, selectedToppings);
  const total = unitPrice * quantity;
  const orderable = item.available;

  const optionName = (option: MenuItemSize | Topping) =>
    getLocalizedText(
      {
        name_en: option.name_en || "",
        name_ja: option.name_ja || "",
        name_vi: option.name_vi || "",
      },
      locale,
    );

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canAddItems || !orderable) return;
    onAddToCart(item, quantity, selectedSize, selectedToppings, notes.trim());
    onClose();
  };

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.sheet}
          lang={locale}
          aria-describedby={description ? `${fieldId}-desc` : undefined}
          onCloseAutoFocus={(event) => {
            const target = returnFocusId
              ? document.getElementById(returnFocusId)
              : null;
            if (target) {
              event.preventDefault();
              target.focus({ preventScroll: true });
            }
          }}
        >
          <span className={styles.grabber} aria-hidden="true" />
          <form onSubmit={submit} className="contents">
            <div className={styles.sheetHead}>
              <Dialog.Title className={styles.sheetTitle}>{name}</Dialog.Title>
              <Dialog.Close className={styles.closeButton} aria-label={t("close")}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </Dialog.Close>
            </div>

            <div className={styles.sheetBody}>
              {item.image_url && !imageFailed ? (
                <div className={styles.dishFigure}>
                  <Image
                    src={item.image_url}
                    alt=""
                    fill
                    sizes="240px"
                    onError={() => setImageFailed(true)}
                  />
                </div>
              ) : null}

              <div className={styles.nameRow}>
                {house ? (
                  <p className={styles.houseNameLarge} lang={houseLocale ?? undefined}>
                    {house}
                  </p>
                ) : null}
                <p className={styles.basePrice}>
                  {fp(selectedSize ? selectedSize.price : item.price)}
                </p>
              </div>

              {description ? (
                <p id={`${fieldId}-desc`} className={styles.description}>
                  {description}
                </p>
              ) : null}

              {optionsLoading && sizes.length === 0 && toppings.length === 0 ? (
                <p className={styles.legendHint} role="status">
                  {t("loading")}
                </p>
              ) : null}

              {sizes.length > 0 ? (
                <fieldset className={styles.fieldset}>
                  <legend className={styles.legend}>
                    <span>{t("size_legend")}</span>
                    <span className={styles.legendHint}>{t("size_required")}</span>
                  </legend>
                  {sizes.map((size) => (
                    <label key={size.id} className={styles.option}>
                      <input
                        type="radio"
                        name={`${fieldId}-size`}
                        value={size.id}
                        checked={selectedSize?.id === size.id}
                        onChange={() => setSizeId(size.id ?? null)}
                      />
                      <span className={styles.optionName}>{optionName(size)}</span>
                      <span className={styles.optionPrice}>{fp(size.price)}</span>
                    </label>
                  ))}
                </fieldset>
              ) : null}

              {toppings.length > 0 ? (
                <fieldset className={styles.fieldset}>
                  <legend className={styles.legend}>
                    <span>{t("toppings_legend")}</span>
                    <span className={styles.legendHint}>{t("optional")}</span>
                  </legend>
                  {toppings.map((topping) => (
                    <label key={topping.id} className={styles.option}>
                      <input
                        type="checkbox"
                        checked={toppingIds.includes(topping.id ?? "")}
                        onChange={(event) => {
                          const id = topping.id ?? "";
                          setToppingIds((current) =>
                            event.target.checked
                              ? [...current, id]
                              : current.filter((value) => value !== id),
                          );
                        }}
                      />
                      <span className={styles.optionName}>{optionName(topping)}</span>
                      <span className={styles.optionPrice}>＋{fp(topping.price)}</span>
                    </label>
                  ))}
                </fieldset>
              ) : null}

              <div className={styles.qtyRow}>
                <span className={styles.qtyLabel} id={`${fieldId}-qty`}>
                  {t("quantity")}
                </span>
                <div className={styles.stepper} role="group" aria-labelledby={`${fieldId}-qty`}>
                  <button
                    type="button"
                    className={styles.stepButton}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    aria-label={t("decrease")}
                  >
                    −
                  </button>
                  <output className={styles.stepValue} aria-live="polite">
                    {quantity}
                  </output>
                  <button
                    type="button"
                    className={styles.stepButton}
                    onClick={() =>
                      setQuantity((q) => Math.min(MAX_DISH_QUANTITY, q + 1))
                    }
                    disabled={quantity >= MAX_DISH_QUANTITY}
                    aria-label={t("increase")}
                  >
                    ＋
                  </button>
                </div>
              </div>

              {showOrderNotes ? (
                <details className={styles.notes} open={Boolean(initialNotes)}>
                  <summary>{t("notes_summary")}</summary>
                  <textarea
                    className={styles.notesArea}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    onFocus={(event) => {
                      const field = event.currentTarget;
                      requestAnimationFrame(() =>
                        field.scrollIntoView({ block: "nearest" }),
                      );
                    }}
                    placeholder={t("notes_placeholder")}
                    maxLength={200}
                    rows={2}
                    aria-label={t("notes_summary")}
                  />
                </details>
              ) : null}
            </div>

            <div className={styles.sheetFoot}>
              {!orderable ? (
                <p className={styles.footHint} role="status">
                  {t("sold_out")}
                </p>
              ) : !canAddItems ? (
                <p className={styles.footHint}>{t("need_table")}</p>
              ) : (
                <>
                  {quantity > 1 ? (
                    <p className={styles.breakdown}>
                      <span>{t("breakdown", { quantity, price: fp(unitPrice) })}</span>
                    </p>
                  ) : null}
                  <button type="submit" className={styles.primary}>
                    <span className={styles.primaryLabel}>
                      {isEditMode ? t("update") : t("add")}
                    </span>
                    <span className={styles.primaryAmount} aria-live="polite">
                      {fp(total)}
                    </span>
                  </button>
                  {!isEditMode ? (
                    <p className={styles.footHint}>{t("not_sent_yet")}</p>
                  ) : null}
                </>
              )}
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
