"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ThemeProvider } from "next-themes";

/** Company control is designed as one dark surface; other areas follow the device. */
export function isAlwaysDark(pathname: string | null): boolean {
  return /^\/[a-z]{2}\/control(\/|$)/.test(pathname ?? "");
}

/**
 * Sets the theme on the document, so dialogs and menus that open outside the
 * page body match it, and sets it before the first paint.
 */
export function AppTheme({ children }: { children: ReactNode }) {
  const forced = isAlwaysDark(usePathname()) ? "dark" : undefined;
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      forcedTheme={forced}
    >
      {children}
    </ThemeProvider>
  );
}
