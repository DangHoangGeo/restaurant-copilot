"use client";

import type { CSSProperties, ReactNode } from "react";
import { useMemo } from "react";
import { createCustomerThemeProperties } from "@/lib/utils/colors";
import styles from "./menu/guest-menu.module.css";

interface GuestPaperStateProps {
  locale: string;
  brandColor?: string | null;
  /** First letter of the restaurant, or an icon, shown in a ring. */
  mark?: ReactNode;
  title?: string;
  message?: string;
  /** Shows a quiet spinner and announces the title as status. */
  busy?: boolean;
  children?: ReactNode;
}

/**
 * Full-page guest state on the same paper as the menu: loading, a refused
 * QR, a missing branch. One message and the next step, nothing else.
 */
export function GuestPaperState({
  locale,
  brandColor,
  mark,
  title,
  message,
  busy = false,
  children,
}: GuestPaperStateProps) {
  const theme = useMemo(
    () => createCustomerThemeProperties(brandColor ?? undefined),
    [brandColor],
  );

  return (
    <div
      className={styles.paper}
      lang={locale}
      style={theme as CSSProperties}
    >
      <div className={styles.statePage}>
        <div
          className={styles.stateCard}
          role={busy ? "status" : undefined}
          aria-busy={busy || undefined}
        >
          {busy ? (
            <div className={styles.loadingMark} aria-hidden="true" />
          ) : mark ? (
            <div className={styles.stateSeal} aria-hidden="true">
              {mark}
            </div>
          ) : null}
          {title ? (
            busy ? (
              <p className={styles.stateText}>{title}</p>
            ) : (
              <h1 className={styles.stateTitle}>{title}</h1>
            )
          ) : null}
          {message ? <p className={styles.stateText}>{message}</p> : null}
          {children ? <div className={styles.stateActions}>{children}</div> : null}
        </div>
      </div>
    </div>
  );
}

export function QrMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
      <path d="M8 12h8" />
    </svg>
  );
}
