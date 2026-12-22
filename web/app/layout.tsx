import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppTheme } from "@/components/common/AppTheme";
import { getLocale } from "next-intl/server";
import { Analytics } from "@vercel/analytics/next";

export const metadata: Metadata = {
  title: "coorder ai | your AI assistant for restaurant management",
  keywords: [
    "restaurant management",
    "AI support",
    "restaurant assistant",
    "restaurant co-pilot",
    "restaurant management software",
    "restaurant management AI",
    "co-pilot",
    "restaurant operations",
    "restaurant software",
    "restaurant AI",
    "order management",
    "menu management",
    "staff management",
    "customer management",
    "restaurant analytics",
    "restaurant efficiency",
    "restaurant technology",
    "restaurant automation",
    "restaurant solutions",
    "restaurant tools",
    "restaurant innovation",
    "restaurant success",
    "restaurant growth",
    "restaurant industry",
  ],
  authors: [
    {
      name: "Coorder AI",
      url: "https://coorder.ai",
    },
  ],
  description:
    "Coorder AI is your co-pilot for restaurant management, providing AI-driven support to streamline operations and enhance efficiency.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // This layout sits above `[locale]`, so its params never hold the locale.
  // `getLocale` reads the one the i18n middleware resolved from the path.
  const locale = await getLocale();

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="antialiased bg-background">
        <AppTheme>
          {children}
          <Analytics />
        </AppTheme>
      </body>
    </html>
  );
}
