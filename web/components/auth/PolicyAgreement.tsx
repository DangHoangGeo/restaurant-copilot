"use client";

import { useId } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import styles from "./auth.module.css";

interface PolicyAgreementProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  error?: string;
}

export function PolicyAgreement({
  checked,
  onCheckedChange,
  error,
}: PolicyAgreementProps) {
  const t = useTranslations("auth.policyAgreement");
  const locale = useLocale();
  const id = useId();

  return (
    <div className={cn(styles.theme, styles.field)}>
      <div className={styles.consent}>
        <span>
          <input
            id={id}
            type="checkbox"
            checked={checked}
            onChange={(event) => onCheckedChange(event.target.checked)}
            aria-label={t("label")}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
          />
        </span>
        <span>
          {t.rich("consent", {
            terms: (chunks) => (
              <Link href={`/${locale}/terms`} target="_blank">
                {chunks}
              </Link>
            ),
            privacy: (chunks) => (
              <Link href={`/${locale}/privacy`} target="_blank">
                {chunks}
              </Link>
            ),
          })}
        </span>
      </div>
      {error && (
        <p id={`${id}-error`} className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
