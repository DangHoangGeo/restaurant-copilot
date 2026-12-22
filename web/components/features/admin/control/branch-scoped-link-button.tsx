"use client";

import { useState, useTransition } from "react";
import { buildBranchPath } from "@/lib/branch-paths";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowUpRight, Loader2 } from "lucide-react";

export function BranchScopedLinkButton({
  restaurantId,
  name,
  busy,
  onBusy,
}: {
  restaurantId: string;
  name: string;
  busy?: boolean;
  onBusy?: (busy: boolean) => void;
}) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("owner.control.workspace");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  async function enter() {
    setFailed(false);
    setLoading(true);
    onBusy?.(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/v1/owner/organization/active-branch", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurant_id: restaurantId }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.success !== true || result.restaurant_id !== restaurantId)
        throw new Error();
      startTransition(() => {
        router.push(buildBranchPath(locale, restaurantId));
        onBusy?.(false);
      });
    } catch {
      setFailed(true);
      onBusy?.(false);
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={enter}
        disabled={busy || loading || pending}
        className="relative inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[#ffc68c] ring-1 ring-inset ring-[#f4bc86]/30 hover:bg-[#f4bc86]/10 disabled:opacity-60"
      >
        {failed ? t("retry") : t("operate")}
        <span className="sr-only"> {name}</span>
        {loading || pending ? (
          <Loader2 className="size-4 shrink-0 motion-safe:animate-spin" />
        ) : (
          <ArrowUpRight className="size-4 shrink-0" />
        )}
      </button>
      {failed && (
        <p role="alert" className="mt-1 max-w-56 text-sm text-[#ffbc9f]">
          {t("switchError", { name })}
        </p>
      )}
    </div>
  );
}
