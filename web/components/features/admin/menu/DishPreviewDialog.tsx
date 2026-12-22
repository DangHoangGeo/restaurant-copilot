"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatPrice } from "@/lib/customerUtils";
import {
  guestPrice,
  guestText,
  type LocalizedNames,
  type MenuLanguage,
} from "@/lib/menu/branch-dish";
import { cn } from "@/lib/utils";

export interface PreviewDish extends LocalizedNames {
  description_en?: string | null;
  description_ja?: string | null;
  description_vi?: string | null;
  image_url?: string | null;
  available: boolean;
  price: number;
  sizes: Array<
    LocalizedNames & { size_key: string; price: number; position: number }
  >;
  toppings: Array<LocalizedNames & { price: number; position: number }>;
}

interface DishPreviewDialogProps {
  dish: PreviewDish;
  /** The branch whose dish this is, or null for the shared company dish. */
  branchName: string | null;
  onClose: () => void;
}

const LANGUAGES: Array<{ code: MenuLanguage; label: string }> = [
  { code: "ja", label: "日本語" },
  { code: "vi", label: "Tiếng Việt" },
  { code: "en", label: "English" },
];

/** The dish as a guest reads it, with the text that still needs translating. */
export function DishPreviewDialog({
  dish,
  branchName,
  onClose,
}: DishPreviewDialogProps) {
  const t = useTranslations("owner.menu.dish");
  const [language, setLanguage] = useState<MenuLanguage>("ja");
  const languageLabel =
    LANGUAGES.find((entry) => entry.code === language)?.label ?? language;

  const name = guestText(dish, "name", language);
  const description = guestText(dish, "description", language);
  const { price, from } = guestPrice(dish);
  const money = (value: number): string => formatPrice(value, "JPY", language);
  const hasAnyDescription = [
    dish.description_en,
    dish.description_ja,
    dish.description_vi,
  ].some((value) => Boolean(value?.trim()));

  const missing: string[] = [];
  if (name.missing) missing.push(t("preview.item_name"));
  if (hasAnyDescription && description.missing) {
    missing.push(t("preview.item_description"));
  }
  for (const size of dish.sizes) {
    const text = guestText(size, "name", language);
    if (text.missing)
      missing.push(t("preview.item_size", { name: size.name_en }));
  }
  for (const topping of dish.toppings) {
    const text = guestText(topping, "name", language);
    if (text.missing) {
      missing.push(t("preview.item_topping", { name: topping.name_en }));
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="overflow-y-auto rounded-2xl border-[#AB6E3C]/20 bg-[#FEFAF6] text-[#2E2117] dark:border-[#F1DCC4]/14 dark:bg-[#20130D] dark:text-[#F8EEDF] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("preview.title")}</DialogTitle>
          <DialogDescription>
            {branchName
              ? t("preview.at_branch", { branch: branchName })
              : t("preview.shared")}
          </DialogDescription>
        </DialogHeader>

        <div
          role="group"
          aria-label={t("preview.language")}
          className="grid grid-cols-3 gap-1 rounded-xl border p-1"
        >
          {LANGUAGES.map((entry) => (
            <button
              key={entry.code}
              type="button"
              lang={entry.code}
              aria-pressed={language === entry.code}
              onClick={() => setLanguage(entry.code)}
              className={cn(
                "min-h-11 whitespace-nowrap rounded-lg px-1 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                language === entry.code
                  ? "bg-[#AB6E3C] text-white"
                  : "text-muted-foreground",
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>

        <article
          lang={language}
          data-testid="guest-view"
          className="overflow-hidden rounded-xl border border-[#E6D6BF] bg-[#FFFAF1] text-[#34251C]"
        >
          {dish.image_url ? (
            <div
              role="img"
              aria-label={name.text}
              className="aspect-[16/9] bg-cover bg-center"
              style={{
                backgroundImage: `url(${JSON.stringify(dish.image_url)})`,
              }}
            />
          ) : null}
          <div className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-4">
              <h3 className="min-w-0 break-words text-xl font-semibold leading-snug text-[#34251C]">
                {name.text}
              </h3>
              <p className="shrink-0 pt-0.5 font-semibold tabular-nums text-[#99391F]">
                {from
                  ? t(`preview.guest.${language}.from`, { price: money(price) })
                  : money(price)}
              </p>
            </div>
            {description.text ? (
              <p className="break-words text-sm leading-6 text-[#5F4A3B]">
                {description.text}
              </p>
            ) : null}
            {dish.sizes.length > 0 ? (
              <PreviewOptions
                title={t(`preview.guest.${language}.sizes`)}
                options={dish.sizes}
                language={language}
                money={money}
              />
            ) : null}
            {dish.toppings.length > 0 ? (
              <PreviewOptions
                title={t(`preview.guest.${language}.toppings`)}
                options={dish.toppings}
                language={language}
                money={(value) => `+${money(value)}`}
              />
            ) : null}
          </div>
        </article>

        <div className="space-y-2 text-sm" aria-live="polite">
          {!dish.available ? <p>{t("preview.hidden_note")}</p> : null}
          {missing.length > 0 ? (
            <>
              <p className="font-medium">
                {t("preview.needs", { language: languageLabel })}
              </p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {missing.map((entry, index) => (
                  <li key={`${entry}-${index}`}>{entry}</li>
                ))}
              </ul>
            </>
          ) : (
            <p>{t("preview.ready", { language: languageLabel })}</p>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={onClose}
        >
          {t("preview.close")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function PreviewOptions({
  title,
  options,
  language,
  money,
}: {
  title: string;
  options: Array<LocalizedNames & { price: number; position: number }>;
  language: MenuLanguage;
  money: (value: number) => string;
}) {
  return (
    <div className="border-t border-[#E6D6BF] pt-3 text-sm">
      <p className="mb-1 font-medium text-[#34251C]">{title}</p>
      <ul className="space-y-1 text-[#5F4A3B]">
        {[...options]
          .sort((left, right) => left.position - right.position)
          .map((option) => (
            <li
              key={`${option.name_en}-${option.position}`}
              className="flex justify-between gap-4"
            >
              <span className="min-w-0 break-words">
                {guestText(option, "name", language).text}
              </span>
              <span className="shrink-0 tabular-nums">
                {money(option.price)}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}
