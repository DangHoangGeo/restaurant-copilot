"use client";

import { useTranslations } from "next-intl";
import {
  Eye,
  EyeOff,
  ImageOff,
  Pencil,
  Smartphone,
  Tag,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/customerUtils";
import {
  guestPrice,
  guestText,
  priceOrigin,
  type BranchDish,
  type DishSaveOutcome,
  type LocalizedNames,
  type MenuLanguage,
} from "@/lib/menu/branch-dish";
import { cn } from "@/lib/utils";

export interface BranchMenuListDish extends BranchDish {
  source: "organization" | "branch";
  image_url?: string | null;
  toppings: Array<LocalizedNames & { id?: string }>;
}

export type DishRowState =
  | "saving"
  /** What the row's last show or hide ended with. */
  | DishSaveOutcome;

interface BranchMenuListProps<Dish extends BranchMenuListDish> {
  title: string;
  rows: Array<{ item: Dish; category: LocalizedNames }>;
  locale: MenuLanguage;
  states: Record<string, DishRowState>;
  onToggle: (dish: Dish) => void;
  onCheckAgain: (dish: Dish) => void;
  onPreview: (dish: Dish) => void;
  onPrice: (dish: Dish) => void;
  onEdit: (dish: Dish) => void;
  onDelete: (dish: Dish) => void;
}

const ACTION =
  "h-11 rounded-lg px-3 text-sm text-[#6F4D35] hover:bg-[#F5EAD8] dark:text-[#F1DCC4] dark:hover:bg-[#332116] sm:h-9";

/** Dishes at one branch: what it sells, for how much, and what to do next. */
export function BranchMenuList<Dish extends BranchMenuListDish>({
  title,
  rows,
  locale,
  states,
  onToggle,
  onCheckAgain,
  onPreview,
  onPrice,
  onEdit,
  onDelete,
}: BranchMenuListProps<Dish>) {
  const t = useTranslations("owner.menu.dish");
  const money = (value: number): string => formatPrice(value, "JPY", locale);

  const priceNote = (dish: Dish): string => {
    const origin = priceOrigin(dish);
    if (origin.kind !== "own") return t("company_price");
    return t(origin.company.from ? "own_price_from" : "own_price", {
      price: money(origin.company.price),
    });
  };

  const stateText = (dish: Dish): string => {
    const state = states[dish.id];
    if (!state) return "";
    if (state === "saving") return t("saving");
    if (state === "denied") return t("denied");
    if (state === "unconfirmed") return t("unconfirmed");
    if (state === "confirmed")
      return t(dish.available ? "saved_selling" : "saved_hidden");
    return t(dish.available ? "not_saved_selling" : "not_saved_hidden");
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-[#AB6E3C]/15 bg-[#FFF7E9]/72 shadow-sm dark:border-[#F1DCC4]/12 dark:bg-[#251810]/72">
      <div className="flex items-baseline justify-between gap-3 border-b border-[#AB6E3C]/12 px-4 py-3 dark:border-[#F1DCC4]/12">
        <h2 className="text-sm font-semibold text-[#2E2117] dark:text-[#F7F1E9]">
          {title}
        </h2>
        <p className="shrink-0 text-sm text-[#7A5D45] dark:text-[#C9B7A0]">
          {t("dish_count", { count: rows.length })}
        </p>
      </div>
      <ul className="divide-y divide-[#AB6E3C]/10 dark:divide-[#F1DCC4]/10">
        {rows.map(({ item, category }) => {
          const name = guestText(item, "name", locale).text;
          const { price, from } = guestPrice(item);
          const state = states[item.id];
          const failed =
            state === "denied" ||
            state === "not_saved" ||
            state === "unconfirmed";
          const options = [...item.sizes, ...item.toppings].map(
            (option) => guestText(option, "name", locale).text,
          );
          return (
            <li
              key={item.id}
              data-dish={item.id}
              className="grid gap-2 px-3 py-3 sm:px-4 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-center lg:gap-6"
            >
              <div className="flex min-w-0 gap-3">
                <div
                  aria-hidden="true"
                  className={cn(
                    "flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#AB6E3C]/14 bg-[#F5EAD8] bg-cover bg-center text-[#8B6E5A] dark:border-[#F1DCC4]/12 dark:bg-[#170F0C] dark:text-[#C9B7A0]",
                    !item.available && "opacity-55",
                  )}
                  style={
                    item.image_url
                      ? {
                          backgroundImage: `url(${JSON.stringify(item.image_url)})`,
                        }
                      : undefined
                  }
                >
                  {!item.image_url ? <ImageOff className="h-4 w-4" /> : null}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 break-words font-semibold leading-snug text-[#2E2117] dark:text-[#F7F1E9]">
                      {name}
                    </p>
                    <p className="shrink-0 font-semibold tabular-nums text-[#2E2117] dark:text-[#F7F1E9]">
                      {from
                        ? t("from_price", { price: money(price) })
                        : money(price)}
                    </p>
                  </div>
                  <p className="mt-1 text-sm text-[#7A5D45] dark:text-[#C9B7A0]">
                    <span
                      className={cn(
                        "font-medium",
                        item.available
                          ? "text-[#3F6B35] dark:text-[#A6C985]"
                          : "text-[#9A3412] dark:text-[#F5B76D]",
                      )}
                    >
                      {t(item.available ? "selling" : "hidden")}
                    </span>
                    {" · "}
                    {guestText(category, "name", locale).text}
                    {item.source === "organization"
                      ? ` · ${priceNote(item)}`
                      : null}
                  </p>
                  {options.length > 0 ? (
                    <p className="mt-0.5 truncate text-sm text-[#7A5D45] dark:text-[#C9B7A0]">
                      {options.join(", ")}
                    </p>
                  ) : null}
                  <p
                    role="status"
                    className={cn(
                      "mt-1 text-sm font-medium empty:hidden",
                      failed
                        ? "text-red-700 dark:text-red-300"
                        : "text-[#6F4D35] dark:text-[#F1DCC4]",
                    )}
                  >
                    {stateText(item)}
                  </p>
                </div>
              </div>

              <div className="-mx-1 flex flex-wrap items-center justify-end gap-1">
                {state === "unconfirmed" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className={ACTION}
                    onClick={() => onCheckAgain(item)}
                  >
                    {t("check_again")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  className={ACTION}
                  aria-label={t("preview_for", { dish: name })}
                  onClick={() => onPreview(item)}
                >
                  <Smartphone className="h-4 w-4" />
                  <span className="hidden sm:inline">
                    {t("preview_action")}
                  </span>
                </Button>
                {item.source === "organization" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className={ACTION}
                    aria-label={t("price_for", { dish: name })}
                    onClick={() => onPrice(item)}
                  >
                    <Tag className="h-4 w-4" />
                    {t("price_action")}
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      className={ACTION}
                      aria-label={t("edit_dish", { dish: name })}
                      onClick={() => onEdit(item)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className={cn(
                        ACTION,
                        "text-[#B42318] dark:text-[#FFB4A8]",
                      )}
                      aria-label={t("delete_dish", { dish: name })}
                      onClick={() => onDelete(item)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 min-w-24 rounded-lg border-[#AB6E3C]/30 bg-[#FEFAF6] text-sm text-[#5B3A20] hover:bg-[#F5EAD8] dark:border-[#F1DCC4]/20 dark:bg-[#2B1A10] dark:text-[#F7F1E9] dark:hover:bg-[#332116] sm:h-9"
                  aria-label={t(item.available ? "hide_dish" : "show_dish", {
                    dish: name,
                  })}
                  disabled={state === "saving"}
                  onClick={() => onToggle(item)}
                >
                  {item.available ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                  {t(item.available ? "hide" : "show")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
