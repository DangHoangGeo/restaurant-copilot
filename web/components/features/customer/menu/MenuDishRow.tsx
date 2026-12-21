"use client";

import { memo, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { formatPrice, getLocalizedText } from "@/lib/customerUtils";
import type { FoodItem } from "@/shared/types/menu";
import styles from "./guest-menu.module.css";

export function dishRowDomId(itemId: string): string {
  return `dish-${itemId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

export function localizedName(
  item: Pick<FoodItem, "name_en" | "name_ja" | "name_vi">,
  locale: string,
): string {
  return getLocalizedText(
    {
      name_en: item.name_en || "",
      name_ja: item.name_ja || "",
      name_vi: item.name_vi || "",
    },
    locale,
  );
}

/**
 * The dish's name in the restaurant's own language, shown beneath the
 * guest's language when it adds something: "Phở bò" under 牛肉のフォー.
 */
export function houseLanguageName(
  item: Pick<FoodItem, "name_en" | "name_ja" | "name_vi">,
  locale: string,
  houseLocale?: string | null,
): string | null {
  if (!houseLocale || houseLocale === locale) return null;
  const key = `name_${houseLocale}` as "name_en" | "name_ja" | "name_vi";
  const house = (item[key] ?? "").trim();
  if (!house) return null;
  return house === localizedName(item, locale).trim() ? null : house;
}

/** Lowest price a guest can pay for the dish, and whether options change it. */
export function dishPriceSummary(item: Pick<FoodItem, "price" | "menu_item_sizes">): {
  price: number;
  varies: boolean;
} {
  const sizes = item.menu_item_sizes ?? [];
  if (sizes.length === 0) return { price: item.price, varies: false };
  const prices = sizes.map((size) => size.price);
  const lowest = Math.min(...prices);
  return { price: lowest, varies: prices.some((price) => price !== lowest) };
}

interface MenuDishRowProps {
  item: FoodItem;
  locale: string;
  houseLocale?: string | null;
  currency?: string;
  qtyInCart: number;
  onOpen: (item: FoodItem, triggerId: string) => void;
  priorityImage?: boolean;
}

function MenuDishRowBase({
  item,
  locale,
  houseLocale,
  currency,
  qtyInCart,
  onOpen,
  priorityImage = false,
}: MenuDishRowProps) {
  const t = useTranslations("customer.menu.guest");
  const [imageFailed, setImageFailed] = useState(false);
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
  const { price, varies } = dishPriceSummary(item);
  const priceText = formatPrice(price, currency, locale);
  const sizeCount = item.menu_item_sizes?.length ?? 0;
  const hasToppings = (item.toppings?.length ?? 0) > 0;
  // Same rule as checkout: the branch's sell-out switch, not stock_level.
  const orderable = item.available;
  const id = dishRowDomId(item.id);

  return (
    <li className={`${styles.row} ${orderable ? "" : styles.rowSoldOut}`}>
      <button
        type="button"
        id={id}
        className={styles.rowButton}
        onClick={() => onOpen(item, id)}
        disabled={!orderable}
      >
        {item.image_url ? (
          <span
            className={`${styles.thumb} ${imageFailed ? styles.thumbMissing : ""}`}
            aria-hidden="true"
          >
            {imageFailed ? null : (
              <Image
                src={item.image_url}
                alt=""
                fill
                sizes="(min-width: 640px) 104px, 88px"
                priority={priorityImage}
                onError={() => setImageFailed(true)}
              />
            )}
          </span>
        ) : (
          <span className={styles.noThumb} aria-hidden="true" />
        )}

        <span className={styles.rowText}>
          <span className={styles.dishName}>{name}</span>
          {house ? (
            <span className={styles.houseName} lang={houseLocale ?? undefined}>
              {house}
            </span>
          ) : null}
          {description ? (
            <span className={styles.dishDesc}>{description}</span>
          ) : null}
          {sizeCount > 1 || hasToppings ? (
            <span className={styles.cueLine}>
              {sizeCount > 1 ? (
                <span>{t("sizes_cue", { count: sizeCount })}</span>
              ) : null}
              {hasToppings ? <span>{t("toppings_cue")}</span> : null}
            </span>
          ) : null}
          {!orderable ? (
            <span className={styles.soldOut}>{t("sold_out")}</span>
          ) : qtyInCart > 0 ? (
            <span className={styles.inCart}>
              {t("in_cart", { count: qtyInCart })}
            </span>
          ) : null}
        </span>

        <span className={styles.priceCol}>
          <span className={styles.price}>
            {varies ? t("price_from", { price: priceText }) : priceText}
          </span>
          {orderable ? (
            <span className={styles.addMark} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

export const MenuDishRow = memo(MenuDishRowBase);
