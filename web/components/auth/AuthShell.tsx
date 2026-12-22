"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { LanguageSwitcher } from "@/components/common/language-switcher";
import { cn } from "@/lib/utils";
import styles from "./auth.module.css";

export function AuthShell({ children }: { children: ReactNode }) {
  const t = useTranslations("auth");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <div className={cn(styles.theme, styles.shell)}>
      <header className={styles.masthead}>
        <Link href={`/${locale}`} className={styles.brand}>
          <Image
            src="/brand/coorder-wordmark.svg"
            alt="CoOrder"
            width={141}
            height={32}
            priority
          />
        </Link>
        <div className={styles.tools}>
          <LanguageSwitcher
            currentLocale={locale}
            onLocaleChange={() => undefined}
            showFlag={false}
          />
          <button
            type="button"
            className="relative grid place-items-center"
            onClick={() =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark")
            }
            aria-label={tCommon("theme.toggle_aria_label")}
          >
            <Sun className="h-5 w-5 dark:hidden" aria-hidden="true" />
            <Moon className="hidden h-5 w-5 dark:block" aria-hidden="true" />
          </button>
        </div>
        <p className={styles.pitch}>
          {t("panel.headlineLead")} {t("panel.headlineAccent")}
        </p>
      </header>
      <main className={styles.sheet}>{children}</main>
      <footer className={styles.footer}>
        <nav aria-label={t("footer.links")}>
          <Link href={`/${locale}/privacy`}>{t("footer.privacy")}</Link>
          <Link href={`/${locale}/terms`}>{t("footer.terms")}</Link>
        </nav>
        <span>© {new Date().getFullYear()} CoOrder</span>
      </footer>
    </div>
  );
}
