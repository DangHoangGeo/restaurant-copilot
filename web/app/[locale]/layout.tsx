import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { Providers } from "../providers";
import { Toaster } from "@/components/ui/toaster";
import { DocumentLanguage } from "@/components/common/DocumentLanguage";
import { ScopedMessages } from "@/components/common/ScopedMessages";
import { routing } from "@/i18n/routing";

interface LocaleLayoutProps {
  children: React.ReactNode;
  params: Promise<{ locale: string; restaurant?: string }>;
}

export default async function LocaleLayout({
  children,
  params,
}: LocaleLayoutProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  // Each area below adds its own translations; see i18n/client-messages.ts.
  return (
    <ScopedMessages scope="shell">
      <DocumentLanguage locale={locale} />
      <Providers>
        {children}
        <Toaster />
      </Providers>
    </ScopedMessages>
  );
}
