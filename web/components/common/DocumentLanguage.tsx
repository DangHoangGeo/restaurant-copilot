"use client";

import { useEffect } from "react";

/**
 * Keeps `<html lang>` on the current language after an in-page language
 * switch. The root layout sets it on the first load but does not render again
 * when only the `[locale]` segment changes.
 */
export function DocumentLanguage({ locale }: { locale: string }) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}
