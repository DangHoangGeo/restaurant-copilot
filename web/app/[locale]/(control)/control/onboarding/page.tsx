import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { buildAuthorizationService } from '@/lib/server/authorization/service';
import { resolveFounderControlContext } from '@/lib/server/control/access';
import { ControlOnboardingContent } from './control-onboarding-content';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'owner.setup' });
  return { title: t('title') };
}

export default async function ControlOnboardingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'owner.setup' });
  const ctx = await resolveFounderControlContext();

  if (!ctx) {
    redirect(`/${locale}/login`);
  }

  if (ctx.organization.approval_status !== 'approved') {
    redirect(`/${locale}/signup/pending-approval?status=${ctx.organization.approval_status}&org=${encodeURIComponent(ctx.organization.public_subdomain || ctx.organization.slug)}`);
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

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">{t('title')}</h1>
      </div>

      <ControlOnboardingContent
        locale={locale}
        initial={{
          name: org.name,
          publicSubdomain: org.public_subdomain,
          timezone: org.timezone,
          currency: org.currency,
          country: org.country ?? 'JP',
          logo_url: org.logo_url ?? null,
          brand_color: org.brand_color ?? '#EA580C',
          description_en: org.description_en ?? '',
          description_ja: org.description_ja ?? '',
          description_vi: org.description_vi ?? '',
          address: org.address ?? '',
          phone: org.phone ?? '',
          email: org.email ?? '',
        }}
        canEdit={canEdit}
      />
    </div>
  );
}
