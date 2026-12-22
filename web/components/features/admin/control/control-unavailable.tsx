"use client";
import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

export function ControlUnavailable() {
  const t = useTranslations("owner.control.workspace");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <p role="alert">{t("loadError")}</p>
      <button
        type="button"
        className="mt-4 min-h-11 rounded-lg bg-[#f5b477] px-5 text-[#291708]"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
      >
        {pending ? t("loading") : t("retry")}
      </button>
    </div>
  );
}
