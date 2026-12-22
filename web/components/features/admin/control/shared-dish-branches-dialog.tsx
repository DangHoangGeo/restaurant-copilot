"use client";

import { useState } from "react";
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
import { Switch } from "@/components/ui/switch";
import { formatPrice } from "@/lib/customerUtils";
import {
  guestPrice,
  saveBranchDish,
  type BranchDish,
  type DishSaveOutcome,
} from "@/lib/menu/branch-dish";
import type { SharedDishAtBranch } from "@/lib/server/organizations/shared-menu-branches";

interface SharedDishBranchesDialogProps {
  dishName: string;
  branches: Array<{ id: string; name: string }>;
  copies: SharedDishAtBranch[];
  locale: string;
  /** Called when the dialog closes; `changed` asks the page to read again. */
  onClose: (changed: boolean) => void;
}

/** Shows or hides one shared dish at the branches the owner chooses. */
export function SharedDishBranchesDialog({
  dishName,
  branches,
  copies,
  locale,
  onClose,
}: SharedDishBranchesDialogProps) {
  const t = useTranslations("owner.menu.dish");
  const copyAt = new Map(copies.map((copy) => [copy.branchId, copy]));
  const [stored, setStored] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(copies.map((copy) => [copy.branchId, copy.available])),
  );
  const [wanted, setWanted] = useState<Record<string, boolean>>(stored);
  const [outcomes, setOutcomes] = useState<
    Record<string, DishSaveOutcome | "saving">
  >({});
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);

  const pending = copies.filter(
    (copy) => wanted[copy.branchId] !== stored[copy.branchId],
  );

  const setAll = (available: boolean) => {
    setWanted(
      Object.fromEntries(copies.map((copy) => [copy.branchId, available])),
    );
    setOutcomes({});
  };

  const save = async () => {
    setSaving(true);
    setChanged(true);
    setOutcomes(
      Object.fromEntries(
        pending.map((copy) => [copy.branchId, "saving" as const]),
      ),
    );
    // One branch at a time, so each reports its own result.
    for (const copy of pending) {
      const available = wanted[copy.branchId];
      const { outcome, workspace } = await saveBranchDish<BranchDish>({
        branchId: copy.branchId,
        itemId: copy.menuItemId,
        change: { available },
        isSaved: (dish) => dish.available === available,
      });
      const read = workspace?.categories
        .flatMap((category) => category.menu_items)
        .find((dish) => dish.id === copy.menuItemId);
      if (read) {
        setStored((current) => ({
          ...current,
          [copy.branchId]: read.available,
        }));
      }
      setOutcomes((current) => ({ ...current, [copy.branchId]: outcome }));
    }
    setSaving(false);
  };

  const message = (branchId: string): string => {
    const outcome = outcomes[branchId];
    const selling = stored[branchId];
    if (outcome === "saving") return t("saving");
    if (outcome === "confirmed")
      return t(selling ? "saved_selling" : "saved_hidden");
    if (outcome === "denied") return t("denied");
    if (outcome === "unconfirmed") return t("unconfirmed");
    if (outcome === "not_saved") {
      return t(selling ? "not_saved_selling" : "not_saved_hidden");
    }
    return "";
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose(changed)}>
      <DialogContent className="overflow-y-auto rounded-2xl border-[#AB6E3C]/20 bg-[#FEFAF6] text-[#2E2117] dark:border-[#F1DCC4]/14 dark:bg-[#20130D] dark:text-[#F8EEDF] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("branches.title", { dish: dishName })}</DialogTitle>
          <DialogDescription>{t("branches.hint")}</DialogDescription>
        </DialogHeader>

        {copies.length > 1 ? (
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={saving}
              onClick={() => setAll(true)}
            >
              {t("branches.sell_all")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={saving}
              onClick={() => setAll(false)}
            >
              {t("branches.hide_all")}
            </Button>
          </div>
        ) : null}

        <ul className="divide-y rounded-xl border">
          {branches.map((branch) => {
            const copy = copyAt.get(branch.id);
            if (!copy) {
              return (
                <li key={branch.id} className="px-4 py-3">
                  <p className="font-medium">{branch.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {t("branches.not_here")}
                  </p>
                </li>
              );
            }
            const { price, from } = guestPrice(copy);
            const money = formatPrice(price, "JPY", locale);
            return (
              <li key={branch.id} className="px-4 py-3">
                <div className="flex min-h-11 items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{branch.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {t(stored[branch.id] ? "selling" : "hidden")} ·{" "}
                      {from ? t("from_price", { price: money }) : money}
                    </p>
                  </div>
                  <Switch
                    className="relative before:absolute before:-inset-x-2 before:-inset-y-3.5 data-[state=checked]:bg-[#AB6E3C] dark:data-[state=checked]:bg-[#F5B76D]"
                    checked={wanted[branch.id]}
                    disabled={saving}
                    aria-label={t("branches.switch", { branch: branch.name })}
                    onCheckedChange={(checked) => {
                      setWanted((current) => ({
                        ...current,
                        [branch.id]: checked,
                      }));
                      setOutcomes(({ [branch.id]: _cleared, ...rest }) => rest);
                    }}
                  />
                </div>
                <p role="status" className="mt-1 text-sm empty:hidden">
                  {message(branch.id)}
                </p>
              </li>
            );
          })}
        </ul>

        <DialogFooter className="gap-2 pb-0">
          <Button
            type="button"
            variant="ghost"
            className="h-11"
            disabled={saving}
            onClick={() => onClose(changed)}
          >
            {t("branches.close")}
          </Button>
          <Button
            type="button"
            className="h-11 bg-[#AB6E3C] text-white hover:bg-[#965B2E]"
            disabled={saving || pending.length === 0}
            onClick={() => void save()}
          >
            {saving
              ? t("saving")
              : t("branches.save", { count: pending.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
