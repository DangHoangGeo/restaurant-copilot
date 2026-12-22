import { getTranslations } from 'next-intl/server';
import { ProfileClient } from '@/components/features/profile/ProfileClient';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'owner.profile' });
  return { title: t('title') };
}

export default function ControlProfilePage() {
  return <ProfileClient />;
}
