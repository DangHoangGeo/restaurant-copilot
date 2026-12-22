import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buildAuthorizationService } from "@/lib/server/authorization/service";
import { resolveFounderControlContext } from "@/lib/server/control/access";
import type { AppLocale } from "@/i18n/locales";
import { ControlOnboardingContent } from "./control-onboarding-content";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "owner.setup" });
  return { title: t("title") };
}

export default async function ControlOnboardingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "owner.setup" });
  const ctx = await resolveFounderControlContext();

  if (!ctx) {
    redirect(`/${locale}/login`);
  }

  if (ctx.organization.approval_status !== "approved") {
    redirect(
      `/${locale}/signup/pending-approval?status=${ctx.organization.approval_status}&org=${encodeURIComponent(ctx.organization.public_subdomain || ctx.organization.slug)}`,
    );
  }

  // Setup runs once. Later changes belong in settings, and a repeated
  // onboarding submit is ignored by the API, so never show the form again.
  // Middleware redirects too; keep the page safe on its own.
  if (ctx.organization.onboarding_completed_at) {
    redirect(`/${locale}/control/overview`);
  }

  const authz = buildAuthorizationService(ctx);
  const canEdit = authz?.canChangeOrgSettings() ?? false;
  const org = ctx.organization;

  const company = {
    name: org.name,
    country: org.country ?? "JP",
    timezone: org.timezone,
    currency: org.currency,
    logo_url: org.logo_url ?? null,
    brand_color: org.brand_color ?? "#b65a2e",
    address: org.address ?? "",
    phone: org.phone ?? "",
    email: org.email ?? "",
    description_en: org.description_en ?? "",
    description_ja: org.description_ja ?? "",
    description_vi: org.description_vi ?? "",
  };

  return (
    <div className="space-y-4">
      <h1 className="mx-auto max-w-[960px] text-[15px] font-medium text-[#C2B6A9]">
        {t("title")}
      </h1>
      {canEdit ? (
        <ControlOnboardingContent
          locale={locale as AppLocale}
          organizationId={org.id}
          publicAddress={
            org.public_subdomain ? `${org.public_subdomain}.coorder.ai` : null
          }
          company={company}
        />
      ) : (
        <p role="alert" className="mx-auto max-w-[960px] leading-7">
          {t("denied")}
        </p>
      )}
    </div>
  );
}
