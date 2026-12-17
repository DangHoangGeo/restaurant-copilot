import { locales, type AppLocale } from "./locales";

/**
 * The locale named by the first path segment, such as `vi` in `/vi/control`.
 *
 * Middleware must read the locale from the path: `req.nextUrl.locale` is only
 * set by the Pages Router i18n config, which this app does not use, so it is
 * always empty and every locale-keyed rule would otherwise apply to `en` only.
 */
export function localeFromPathname(pathname: string): AppLocale | null {
  const segment = pathname.split("/")[1] ?? "";
  return (locales as readonly string[]).includes(segment)
    ? (segment as AppLocale)
    : null;
}
