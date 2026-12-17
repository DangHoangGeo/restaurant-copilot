// Plain constants so server code and tests can read the locale list without
// loading next-intl.
export const locales = ["en", "ja", "vi"] as const;
export const defaultLocale = "en";

export type AppLocale = (typeof locales)[number];
