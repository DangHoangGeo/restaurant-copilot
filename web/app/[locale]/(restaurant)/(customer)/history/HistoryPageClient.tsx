"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCustomerData } from "@/components/features/customer/layout/CustomerDataContext";
import { GuestPaperState } from "@/components/features/customer/GuestPaperState";
import { QRCodeDialog } from "@/components/features/customer/QRCodeDialog";
import styles from "@/components/features/customer/menu/guest-menu.module.css";
import { formatPrice } from "@/lib/customerUtils";
import { buildCustomerPath } from "@/lib/customer-branch";
import {
  createCustomerBrandTheme,
  createCustomerThemeProperties,
} from "@/lib/utils/colors";
import type { OrderHistoryResponse, OrderItem, Topping } from "./types";
import {
  checkTotals,
  groupIntoRounds,
  itemStatusOf,
  lineAmount,
} from "./guest-check";

interface HistoryPageClientProps {
  locale: string;
}

const POLL_INTERVAL_MS = 30_000;
const TERMINAL_STATUSES = ["completed", "canceled"];

function localized(
  value: { name_en?: string | null; name_ja?: string | null; name_vi?: string | null },
  locale: string,
): string {
  const byLocale =
    locale === "ja" ? value.name_ja : locale === "vi" ? value.name_vi : value.name_en;
  return (byLocale || value.name_en || "").trim();
}

export function HistoryPageClient({ locale }: HistoryPageClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    restaurantSettings,
    sessionData,
    activeBranchCode,
    isLoading: contextLoading,
  } = useCustomerData();
  const t = useTranslations("customer.orderHistory");

  const [historyData, setHistoryData] = useState<OrderHistoryResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [showQRDialog, setShowQRDialog] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [passcodeCopied, setPasscodeCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // Shown once after the server accepted a round (the menu adds ?sent=1).
  // Only "received" is confirmed here; kitchen progress comes from the
  // line statuses below.
  const [justSent] = useState(() => searchParams.get("sent") === "1");

  useEffect(() => {
    if (!justSent) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("sent");
    window.history.replaceState(window.history.state, "", url.toString());
  }, [justSent]);

  const sessionId = searchParams.get("sessionId") || sessionData.sessionId;
  const restaurantId = restaurantSettings?.id;

  // The latest order status, read by the poller without restarting it.
  const orderStatusRef = useRef<string | undefined>(undefined);
  orderStatusRef.current = historyData?.order?.status;
  const requestRef = useRef(0);
  // Messages are read through a ref so a new translator never restarts polling.
  const tRef = useRef(t);
  tRef.current = t;

  const fetchHistory = useCallback(
    async (mode: "initial" | "silent" | "manual") => {
      if (!sessionId || !restaurantId) return;
      const requestId = ++requestRef.current;
      if (mode === "initial") setIsLoading(true);
      if (mode === "manual") setRefreshing(true);
      try {
        const params = new URLSearchParams({ sessionId, restaurantId });
        const response = await fetch(
          `/api/v1/customer/orders/session-info?${params.toString()}`,
          { cache: "no-store" },
        );
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error("history unavailable");
        if (requestId !== requestRef.current) return;
        setHistoryData(data);
        setError(null);
        setRefreshFailed(false);
        setUpdatedAt(new Date());
      } catch {
        if (requestId !== requestRef.current) return;
        // Keep what was confirmed before; say that it may be out of date.
        if (mode === "initial") setError(tRef.current("error_message"));
        else setRefreshFailed(true);
      } finally {
        if (requestId === requestRef.current) {
          if (mode === "initial") setIsLoading(false);
          if (mode === "manual") setRefreshing(false);
        }
      }
    },
    [restaurantId, sessionId],
  );

  useEffect(() => {
    if (contextLoading) return;
    if (!sessionId || !restaurantId) {
      setError(
        sessionId
          ? tRef.current("error_message")
          : tRef.current("error_no_session"),
      );
      setIsLoading(false);
      return;
    }
    void fetchHistory("initial");

    const poll = () => {
      const status = orderStatusRef.current;
      if (!status || TERMINAL_STATUSES.includes(status)) return;
      if (document.visibilityState !== "visible") return;
      void fetchHistory("silent");
    };
    const interval = window.setInterval(poll, POLL_INTERVAL_MS);
    // Returning to the tab is when a guest looks: read fresh status then.
    const onVisible = () => {
      if (document.visibilityState === "visible") poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [contextLoading, fetchHistory, reloadKey, restaurantId, sessionId]);

  const getPasscode = () => historyData?.order?.session_code ?? "";

  const copyPasscode = async () => {
    const passcode = getPasscode();
    if (!passcode) return;
    try {
      await navigator.clipboard.writeText(passcode);
      setPasscodeCopied(true);
      window.setTimeout(() => setPasscodeCopied(false), 1500);
    } catch {
      // The code stays visible to read aloud.
    }
  };

  const escHtml = (str: string): string =>
    str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const handlePrintReceipt = async () => {
    if (!historyData?.order) return;
    setIsPrinting(true);
    try {
      const printWindow = window.open("", "_blank");
      if (!printWindow) return;

      const order = historyData.order;
      const currency = restaurantSettings?.currency || "JPY";
      const fpLocal = (amount: number) =>
        new Intl.NumberFormat(locale, {
          style: "currency",
          currency,
          maximumFractionDigits: 0,
        }).format(amount);
      const receiptItemSubtotal = (order.items || []).reduce((sum, item) => {
        return itemStatusOf(item.status) === "canceled"
          ? sum
          : sum + lineAmount(item);
      }, 0);
      const receiptTax = order.tax_amount ?? 0;
      const receiptSubtotal =
        receiptItemSubtotal ||
        Math.max((order.total_amount || 0) - receiptTax, 0);
      const receiptTotal = receiptSubtotal + receiptTax;

      const receiptHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <title>${escHtml(t("receipt_title", { orderId: order.id.slice(-8) }))}</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; line-height: 1.4; }
            .header { text-align: center; margin-bottom: 20px; }
            .order-info { margin-bottom: 20px; }
            .items { margin-bottom: 20px; }
            .item { margin-bottom: 6px; padding: 4px 0; border-bottom: 1px solid #eee; }
            .item-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px; }
            .item-name { font-weight: bold; }
            .item-price { font-weight: bold; }
            .item-details { font-size: 0.9em; color: #666; margin: 2px 0; }
            .quantity-size { display: flex; align-items: center; gap: 8px; }
            .total { font-weight: bold; font-size: 18px; margin-top: 20px; text-align: right; border-top: 2px solid #333; padding-top: 10px; }
            @media print { body { margin: 0; } }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${escHtml(restaurantSettings?.name || "Restaurant")}</h1>
            <p>${escHtml(restaurantSettings?.address || "")}</p>
            <p>${escHtml(restaurantSettings?.phone || "")}</p>
            <p>${escHtml(t("receipt_title", { orderId: order.id.slice(-8) }))}</p>
          </div>
          <div class="order-info">
            <p><strong>${escHtml(t("table"))}</strong> ${escHtml(order.table_name || "")}</p>
            <p><strong>${escHtml(t("date"))}</strong> ${escHtml(formatDate(order.created_at))} ${escHtml(formatTime(order.created_at))}</p>
          </div>
          <div class="items">
            <h3>${escHtml(t("items"))}</h3>
            ${(order.items || [])
              .map((item) => {
                const sizeName = getSizeName(item);
                const itemStatus = itemStatusOf(item.status);
                const quantityDisplay = sizeName
                  ? `× ${item.quantity} (${escHtml(sizeName)})`
                  : `× ${item.quantity}`;
                const itemTotal = lineAmount(item);
                return `
                  <div class="item">
                    <div class="item-header">
                      <div class="item-name">${escHtml(getMenuItemName(item))}</div>
                      <div class="item-price">${escHtml(fpLocal(itemTotal))}</div>
                    </div>
                    <div class="item-details">${escHtml(t(`item_status.${itemStatus}`))}</div>
                    <div class="quantity-size">
                      <span>${quantityDisplay}</span>
                    </div>
                    ${item.toppings && item.toppings.length > 0 ? `<div class="item-details">${escHtml(t("toppings"))}: ${item.toppings.map((tp) => escHtml(getToppingName(tp))).join(", ")}</div>` : ""}
                    ${item.notes ? `<div class="item-details">${escHtml(t("notes"))}: ${escHtml(item.notes)}</div>` : ""}
                  </div>
                `;
              })
              .join("")}
          </div>
          <div class="total">
            <div style="border-top: 1px solid #333; padding-top: 8px;">
              <div>${escHtml(t("before_tax"))}: ${escHtml(fpLocal(receiptSubtotal))}</div>
              <div>${escHtml(t("tax"))}: ${escHtml(fpLocal(receiptTax))}</div>
              <div style="font-size: 20px; margin-top: 4px;">${escHtml(t("after_tax"))}: ${escHtml(fpLocal(receiptTotal))}</div>
            </div>
          </div>
        </body>
        </html>
      `;

      printWindow.document.documentElement.innerHTML = receiptHtml;
      printWindow.focus();
      printWindow.print();
      printWindow.close();
    } catch (err) {
      console.error("Failed to print receipt:", err);
    } finally {
      setIsPrinting(false);
    }
  };

  const formatTime = (dateString: string) =>
    new Date(dateString).toLocaleTimeString(locale, {
      hour: "2-digit",
      minute: "2-digit",
    });

  const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleDateString(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

  const getMenuItemName = (item: OrderItem) => localized(item, locale);
  const getSizeName = (item: OrderItem) =>
    item.menu_item_sizes ? localized(item.menu_item_sizes, locale) : null;
  const getToppingName = (topping: Topping) => localized(topping, locale);

  const currency = restaurantSettings?.currency;
  const fp = (amount: number) => formatPrice(amount, currency, locale);

  const customerTheme = useMemo(
    () => createCustomerBrandTheme(restaurantSettings?.primaryColor),
    [restaurantSettings?.primaryColor],
  );
  const themeProperties = useMemo(
    () => createCustomerThemeProperties(customerTheme.primary),
    [customerTheme.primary],
  );
  const brandColor = customerTheme.primary;
  const companyName =
    restaurantSettings?.companyName || restaurantSettings?.name || "";
  const branchName = restaurantSettings?.name ?? "";

  const menuPath = useCallback(
    (withSession: boolean) => {
      const params = new URLSearchParams();
      if (withSession && sessionId) params.set("sessionId", sessionId);
      return buildCustomerPath({
        locale,
        path: "menu",
        branchCode: activeBranchCode,
        searchParams: params,
      });
    },
    [activeBranchCode, locale, sessionId],
  );

  const navigateToMenu = () => {
    router.push(menuPath(sessionData.sessionStatus === "active"));
  };

  const [shareUrl, setShareUrl] = useState("");
  useEffect(() => {
    setShareUrl(sessionId ? window.location.origin + menuPath(true) : "");
  }, [menuPath, sessionId]);

  if (isLoading || contextLoading) {
    return (
      <GuestPaperState
        locale={locale}
        brandColor={brandColor}
        busy
        title={t("loading")}
      />
    );
  }

  if (error || !historyData) {
    return (
      <GuestPaperState
        locale={locale}
        brandColor={brandColor}
        mark={Array.from(companyName)[0] ?? "·"}
        title={t("error_title")}
        message={error || t("error_message")}
      >
        {sessionId ? (
          <button
            type="button"
            className={styles.primary}
            onClick={() => setReloadKey((key) => key + 1)}
          >
            <span className={styles.primaryLabel}>{t("retry")}</span>
          </button>
        ) : null}
        <button type="button" className={styles.secondary} onClick={navigateToMenu}>
          {t("back_to_menu")}
        </button>
      </GuestPaperState>
    );
  }

  const order = historyData.order;
  const orderStatus = order?.status;
  const items = order?.items ?? [];
  const rounds = groupIntoRounds(items);
  const totals = checkTotals(items, order?.total_amount, order?.tax_amount);
  const activeCount = items
    .filter((item) => itemStatusOf(item.status) !== "canceled")
    .reduce((sum, item) => sum + item.quantity, 0);
  const canAddMore =
    orderStatus !== "completed" &&
    orderStatus !== "canceled" &&
    sessionData.sessionStatus === "active";
  const scope = [
    branchName && branchName !== companyName ? branchName : null,
    order?.table_name ? t("table_label", { table: order.table_name }) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={styles.paper}
      lang={locale}
      style={themeProperties as CSSProperties}
    >
      <header className={styles.masthead}>
        <div className={styles.mastInner}>
          <button
            type="button"
            className={styles.backButton}
            onClick={navigateToMenu}
            aria-label={t("back_to_menu")}
            title={t("back_to_menu")}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          {restaurantSettings?.logoUrl ? (
            <Image
              src={restaurantSettings.logoUrl}
              alt=""
              width={40}
              height={40}
              className={styles.sealLogo}
            />
          ) : null}
          <div className={styles.titleBlock}>
            <h1 className={styles.title}>{companyName}</h1>
            {scope ? <span className={styles.scopeLine}>{scope}</span> : null}
          </div>
          <div className={styles.mastActions}>
            {sessionId && canAddMore ? (
              <button
                type="button"
                className={styles.iconButton}
                onClick={() => setShowQRDialog(true)}
                aria-label={t("share_session")}
                title={t("share_session")}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="9" cy="8" r="3.2" />
                  <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
                  <path d="M17 8v6M14 11h6" />
                </svg>
              </button>
            ) : null}
            {orderStatus === "completed" ? (
              <button
                type="button"
                className={styles.iconButton}
                onClick={handlePrintReceipt}
                disabled={isPrinting}
                aria-label={t("print_receipt")}
                title={isPrinting ? t("printing_receipt") : t("print_receipt")}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2" />
                  <path d="M7 14h10v6H7z" />
                </svg>
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className={styles.check}>
        {justSent && order ? (
          <div className={styles.sentNote} role="status">
            <span className={styles.sentStamp} aria-hidden="true">
              {t("sent_stamp")}
            </span>
            <div>
              <strong>{t("sent_title")}</strong>
              <p>{t("sent_message")}</p>
            </div>
          </div>
        ) : null}

        <section className={styles.slip} aria-labelledby="guest-check-title">
          <div className={styles.slipHead}>
            <div>
              <h2 className={styles.slipTitle} id="guest-check-title">
                {t("check_title")}
              </h2>
              {order ? (
                <p className={styles.slipMeta}>
                  {order.guest_count ? (
                    <span>{t("guests", { count: order.guest_count })}</span>
                  ) : null}
                  {order.created_at ? (
                    <span>
                      {t("started_at", {
                        date: formatDate(order.created_at),
                        time: formatTime(order.created_at),
                      })}
                    </span>
                  ) : null}
                </p>
              ) : null}
            </div>
            {orderStatus && TERMINAL_STATUSES.includes(orderStatus) ? (
              <span className={styles.orderState}>
                {t(`status.${orderStatus as "completed" | "canceled"}`)}
              </span>
            ) : null}
          </div>

          {getPasscode() && canAddMore ? (
            <div className={styles.codeRow}>
              <span>
                <span className={styles.visuallyHidden}>{t("session_code")}: </span>
                <span aria-hidden="true">{t("session_code")}</span>
              </span>
              <span className={styles.stubCode}>{getPasscode()}</span>
              <button
                type="button"
                className={styles.textButton}
                onClick={() => void copyPasscode()}
                aria-live="polite"
              >
                {passcodeCopied ? t("copied") : t("copy")}
              </button>
            </div>
          ) : null}

          {!order || items.length === 0 ? (
            <div className={styles.emptySlip}>
              <p>{t("no_orders")}</p>
              {canAddMore || !order ? (
                <button type="button" className={styles.primary} onClick={navigateToMenu}>
                  <span className={styles.primaryLabel}>{t("start_ordering")}</span>
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {rounds.map((round) => (
                <section
                  key={round.sentAt || round.number}
                  className={styles.round}
                  aria-labelledby={`round-${round.number}`}
                >
                  <h3 className={styles.roundHead} id={`round-${round.number}`}>
                    <span>{t("round_label", { number: round.number })}</span>
                    {round.sentAt ? <span>{formatTime(round.sentAt)}</span> : null}
                  </h3>
                  <ul className={styles.checkLines}>
                    {round.items.map((item) => {
                      const status = itemStatusOf(item.status);
                      const sizeName = getSizeName(item);
                      const toppingNames = (item.toppings ?? []).map(getToppingName);
                      const details = [
                        sizeName,
                        toppingNames.length ? `＋ ${toppingNames.join(", ")}` : null,
                      ].filter(Boolean);
                      return (
                        <li
                          key={item.id}
                          className={`${styles.checkLine} ${status === "canceled" ? styles.lineCanceled : ""}`}
                        >
                          <span className={styles.checkName}>
                            <span className={styles.lineQty}>{item.quantity} ×</span>{" "}
                            {getMenuItemName(item)}
                          </span>
                          <span className={styles.checkAmount}>{fp(lineAmount(item))}</span>
                          {details.length ? (
                            <p className={styles.checkDetail}>{details.join(" · ")}</p>
                          ) : null}
                          {item.notes ? (
                            <p className={styles.checkNote}>{item.notes}</p>
                          ) : null}
                          <span className={styles.kitchen} data-state={status}>
                            {t(`kitchen.${status}`)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}

              <div className={styles.checkTotals}>
                {totals.tax > 0 ? (
                  <>
                    <div className={styles.checkTotalsRow}>
                      <span>{t("before_tax")}</span>
                      <span>{fp(totals.subtotal)}</span>
                    </div>
                    <div className={styles.checkTotalsRow}>
                      <span>{t("tax")}</span>
                      <span>{fp(totals.tax)}</span>
                    </div>
                  </>
                ) : null}
                <div className={styles.checkGrand}>
                  <span>
                    {t("so_far", { count: activeCount })}
                  </span>
                  <span>{fp(totals.total)}</span>
                </div>
              </div>
            </>
          )}
        </section>

        <div className={styles.freshness}>
          <span role="status">
            {refreshFailed
              ? t("refresh_failed")
              : updatedAt
                ? t("updated_at", {
                    time: updatedAt.toLocaleTimeString(locale, {
                      hour: "2-digit",
                      minute: "2-digit",
                    }),
                  })
                : null}
          </span>
          <button
            type="button"
            className={styles.textButton}
            onClick={() => void fetchHistory("manual")}
            disabled={refreshing}
            aria-busy={refreshing}
          >
            {refreshing ? t("refreshing") : t("refresh")}
          </button>
        </div>

        {canAddMore && items.length > 0 ? (
          <button
            type="button"
            className={styles.checkAddMore}
            onClick={navigateToMenu}
          >
            {t("add_more_items")}
          </button>
        ) : null}
      </main>

      {sessionId && shareUrl ? (
        <QRCodeDialog
          isOpen={showQRDialog}
          onClose={() => setShowQRDialog(false)}
          shareUrl={shareUrl}
        />
      ) : null}
    </div>
  );
}
