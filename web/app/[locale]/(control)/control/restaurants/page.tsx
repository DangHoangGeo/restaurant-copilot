import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ControlRestaurantsClient } from "@/components/features/admin/control/control-restaurants-client";
import { resolveFounderControlContext } from "@/lib/server/control/access";
import {
  controlAccess,
  getControlWorkspace,
} from "@/lib/server/control/workspace";
import { ControlUnavailable } from "@/components/features/admin/control/control-unavailable";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "owner.branches" });
  return { title: t("pageTitle") };
}

export default async function ControlRestaurantsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const ctx = await resolveFounderControlContext();

  if (!ctx) {
    notFound();
  }

  if (!controlAccess(ctx).restaurants) notFound();
  const data = await getControlWorkspace(ctx, locale).catch(() => null);
  if (!data) return <ControlUnavailable />;

  return (
    <ControlRestaurantsClient
      data={{ branches: data.branches, month: data.month, access: data.access }}
      companyPublicSubdomain={ctx.organization.public_subdomain ?? null}
      currency={ctx.organization.currency}
    />
  );
}
