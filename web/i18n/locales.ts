// Plain constants so server code and tests can read the locale list without
// loading next-intl.
export const locales = ["en", "ja", "vi"] as const;
export const defaultLocale = "en";

export type AppLocale = (typeof locales)[number];

/** Each language in its own name, so a reader can find theirs in any locale. */
export const LOCALE_LABELS: Record<AppLocale, string> = {
  en: "English",
  ja: "日本語",
  vi: "Tiếng Việt",
};
