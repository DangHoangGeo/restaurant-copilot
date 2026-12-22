"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatPrice } from "@/lib/customerUtils";
import {
  guestText,
  saveBranchDish,
  type BranchDish,
  type DishSaveOutcome,
  type DishSaveResult,
  type MenuLanguage,
} from "@/lib/menu/branch-dish";

interface BranchPriceDialogProps<Dish extends BranchDish> {
  dish: Dish;
  dishName: string;
  branch: { id: string; name: string };
  locale: MenuLanguage;
  onSaved: (result: DishSaveResult<Dish>) => void;
  onClose: () => void;
}

const BASE = "base";

function readPrice(value: string): number | null {
  const text = value.normalize("NFKC").replace(/[,\s]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : null;
}

/** Sets what one branch charges for a dish shared by the company. */
export function BranchPriceDialog<Dish extends BranchDish>({
  dish,
  dishName,
  branch,
  locale,
  onSaved,
  onClose,
}: BranchPriceDialogProps<Dish>) {
  const t = useTranslations("owner.menu.dish");
  const company = dish.company_price ?? null;
  const rows =
    dish.sizes.length > 0
      ? dish.sizes.map((size) => ({
          key: size.size_key,
          label: guestText(size, "name", locale).text,
          price: size.price,
          company: company?.sizes[size.size_key],
        }))
      : [
          {
            key: BASE,
            label: t("price.base"),
            price: dish.price,
            company: company?.price,
          },
        ];
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((row) => [row.key, String(row.price)])),
  );
  const [showInvalid, setShowInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<DishSaveOutcome | null>(null);

  const useCompanyPrice = () =>
    setValues((current) =>
      Object.fromEntries(
        rows.map((row) => [row.key, String(row.company ?? current[row.key])]),
      ),
    );

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const prices = new Map<string, number>();
    for (const row of rows) {
      const price = readPrice(values[row.key] ?? "");
      if (price === null) {
        setShowInvalid(true);
        return;
      }
      prices.set(row.key, price);
    }

    const followsCompany =
      company !== null &&
      rows.every(
        (row) =>
          row.company === undefined || row.company === prices.get(row.key),
      );
    const change =
      dish.sizes.length > 0
        ? {
            // The unused base price must match too, or the dish keeps its mark
            // as having its own price after going back to the company's.
            ...(followsCompany ? { price: company.price } : {}),
            sizes: dish.sizes.map((size) => ({
              size_key: size.size_key,
              name_en: size.name_en,
              name_ja: size.name_ja ?? undefined,
              name_vi: size.name_vi ?? undefined,
              position: size.position,
              price: prices.get(size.size_key) ?? size.price,
            })),
          }
        : { price: prices.get(BASE) ?? dish.price };

    setSaving(true);
    setProblem(null);
    const result = await saveBranchDish<Dish>({
      branchId: branch.id,
      itemId: dish.id,
      change,
      isSaved: (saved) =>
        saved.sizes.length > 0
          ? saved.sizes.every(
              (size) => size.price === prices.get(size.size_key),
            )
          : saved.price === prices.get(BASE),
    });
    setSaving(false);
    if (result.workspace) onSaved(result);
    if (result.outcome === "confirmed") onClose();
    else setProblem(result.outcome);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="overflow-y-auto rounded-2xl border-[#AB6E3C]/20 bg-[#FEFAF6] text-[#2E2117] dark:border-[#F1DCC4]/14 dark:bg-[#20130D] dark:text-[#F8EEDF] sm:max-w-md">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              {t("price.title", { branch: branch.name })}
            </DialogTitle>
            <DialogDescription>
              {dishName}. {t("price.hint")}
              {dish.sizes.length > 0 ? ` ${t("price.sizes_hint")}` : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {rows.map((row) => {
              const invalid =
                showInvalid && readPrice(values[row.key] ?? "") === null;
              const id = `price-${row.key}`;
              return (
                <div key={row.key} className="space-y-1.5">
                  <label htmlFor={id} className="text-sm font-medium">
                    {row.label}
                  </label>
                  <Input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    className="h-11 text-base tabular-nums"
                    value={values[row.key] ?? ""}
                    aria-invalid={invalid}
                    aria-describedby={`${id}-note`}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        [row.key]: event.target.value,
                      }))
                    }
                  />
                  <p
                    id={`${id}-note`}
                    className={
                      invalid
                        ? "text-sm text-red-700 dark:text-red-300"
                        : "text-sm text-muted-foreground"
                    }
                  >
                    {invalid
                      ? t("price.invalid")
                      : row.company !== undefined
                        ? t("price.company_value", {
                            price: formatPrice(row.company, "JPY", locale),
                          })
                        : null}
                  </p>
                </div>
              );
            })}
          </div>

          {company ? (
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={saving}
              onClick={useCompanyPrice}
            >
              {t("price.use_company")}
            </Button>
          ) : null}

          <p
            role="status"
            className="text-sm text-red-700 empty:hidden dark:text-red-300"
          >
            {problem === "denied"
              ? t("denied")
              : problem === "not_saved"
                ? t("not_saved_price")
                : problem === "unconfirmed"
                  ? t("unconfirmed")
                  : ""}
          </p>

          <DialogFooter className="gap-2 pb-0">
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              disabled={saving}
              onClick={onClose}
            >
              {t("price.cancel")}
            </Button>
            <Button
              type="submit"
              className="h-11 bg-[#AB6E3C] text-white hover:bg-[#965B2E]"
              disabled={saving}
            >
              {saving ? t("saving") : t("price.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
