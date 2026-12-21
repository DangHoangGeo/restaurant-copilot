"use client";

import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import QRCode from "react-qr-code";
import { useLocale, useTranslations } from "next-intl";
import styles from "./menu/guest-menu.module.css";

interface QRCodeDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Full address of this branch's menu for the current seating. */
  shareUrl: string;
}

/**
 * Lets a guest bring tablemates into the same seating. The link carries the
 * seating, so the sheet says plainly who should see it.
 */
export function QRCodeDialog({ isOpen, onClose, shareUrl }: QRCodeDialogProps) {
  const locale = useLocale();
  const t = useTranslations("customer.orderHistory");
  const tMenu = useTranslations("customer.menu.dish");
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const copyLink = async () => {
    setCopyFailed(false);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  };

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.sheet}
          lang={locale}
          aria-describedby="share-seating-desc"
        >
          <span className={styles.grabber} aria-hidden="true" />
          <div className={styles.sheetHead}>
            <Dialog.Title className={styles.sheetTitle}>
              {t("share_qr_title")}
            </Dialog.Title>
            <Dialog.Close className={styles.closeButton} aria-label={tMenu("close")}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Dialog.Close>
          </div>
          <div className={styles.sheetBody}>
            <p className={styles.shareIntro} id="share-seating-desc">
              {t("share_qr_description")}
            </p>
            <div className={styles.qrFrame}>
              <QRCode
                value={shareUrl || " "}
                size={208}
                fgColor="#2a1e16"
                bgColor="#ffffff"
                aria-hidden="true"
              />
            </div>
            <p className={styles.shareWarning}>{t("share_warning")}</p>
            {copyFailed ? (
              <p className={styles.formError} role="alert">
                {t("copy_failed")}
              </p>
            ) : null}
          </div>
          <div className={styles.sheetFoot}>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => void copyLink()}
              aria-live="polite"
            >
              {copied ? t("link_copied") : t("copy_link")}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
