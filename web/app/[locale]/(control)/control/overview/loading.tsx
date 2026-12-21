import { getTranslations } from "next-intl/server";

export default async function Loading() {
  const t = await getTranslations("owner.control.workspace");
  return (
    <div role="status" className="mx-auto max-w-6xl space-y-4">
      <p className="rounded-xl bg-white/5 p-6 text-sm text-[#f5b477]">
        {t("loading")}
      </p>
      <div
        aria-hidden
        className="h-28 rounded-xl bg-white/5 motion-safe:animate-pulse"
      />
      <div
        aria-hidden
        className="h-28 rounded-xl bg-white/5 motion-safe:animate-pulse"
      />
    </div>
  );
}
