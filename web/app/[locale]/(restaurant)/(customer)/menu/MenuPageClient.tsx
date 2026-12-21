"use client";

import { SmartMenu } from "@/components/features/customer/menu/SmartMenu";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  ViewType,
  ViewProps,
} from "@/components/features/customer/screens/types";
import { useCustomerData } from "@/components/features/customer/layout/CustomerDataContext";
import { useTranslations } from "next-intl";
import * as Dialog from "@radix-ui/react-dialog";
import {
  GuestPaperState,
  QrMark,
} from "@/components/features/customer/GuestPaperState";
import styles from "@/components/features/customer/menu/guest-menu.module.css";
import { getSubdomainFromHost } from "@/lib/utils";
import { buildCustomerPath } from "@/lib/customer-branch";
import { createCustomerBrandTheme } from "@/lib/utils/colors";
import {
  CUSTOMER_SESSION_CODE_LENGTH,
  sanitizeCustomerSessionCodeInput,
} from "@/shared/customer-session";

interface MenuPageClientProps {
  locale: string;
}

export function MenuPageClient({ locale }: MenuPageClientProps) {
  const router = useRouter();
  const {
    restaurantSettings,
    sessionParams,
    activeBranchCode,
    sessionData,
    setSessionId,
    isLoading: contextLoading,
  } = useCustomerData();
  const t = useTranslations("customer.session");

  // Local state
  const [tableId, setTableId] = useState<string | null>(
    sessionParams.tableId || null,
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Session dialog states
  const [guestCount, setGuestCount] = useState<number>(1);
  const [showGuestDialog, setShowGuestDialog] = useState<boolean>(false);
  const [guestDialogStep, setGuestDialogStep] = useState<"guests" | "passcode">(
    "guests",
  );
  const [isStartingSession, setIsStartingSession] = useState<boolean>(false);
  const [showJoinDialog, setShowJoinDialog] = useState<boolean>(false);
  const [passcode, setPasscode] = useState<string>("");
  const [sessionPasscode, setSessionPasscode] = useState<string>("");
  const [pendingSessionId, setPendingSessionId] = useState<string>("");
  const [requirePasscode, setRequirePasscode] = useState<boolean>(false);
  const [startSessionError, setStartSessionError] = useState<string | null>(
    null,
  );
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoiningSession, setIsJoiningSession] = useState<boolean>(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [passcodeCopied, setPasscodeCopied] = useState<boolean>(false);

  const customerTheme = useMemo(
    () => createCustomerBrandTheme(restaurantSettings?.primaryColor),
    [restaurantSettings?.primaryColor],
  );
  const brandColor = customerTheme.primary;
  const companyName =
    restaurantSettings?.companyName ?? restaurantSettings?.name ?? "";
  const branchName = restaurantSettings?.name ?? "";
  const tagline = useMemo(() => {
    if (!restaurantSettings) return null;
    const byLocale: Record<string, string | null | undefined> = {
      en: restaurantSettings.tagline_en,
      ja: restaurantSettings.tagline_ja,
      vi: restaurantSettings.tagline_vi,
    };
    return (byLocale[locale] || restaurantSettings.tagline_en || "").trim() || null;
  }, [locale, restaurantSettings]);
  const activeSessionId =
    sessionData.sessionId || sessionParams.sessionId || "";
  const activeTableNumber =
    sessionData.tableNumber || sessionParams.tableNumber || "";

  // Handle session resolution for QR codes and session parameters
  useEffect(() => {
    if (
      !sessionParams.code &&
      !sessionParams.sessionId &&
      !(sessionParams.branch && sessionParams.table)
    ) {
      return;
    }

    const resolveSession = async () => {
      setIsLoading(true);
      setResolveError(null);

      try {
        // Handle existing sessionId parameter (direct session access)
        if (sessionParams.sessionId) {
          // Context already handles this, we just need to verify it's still valid
        } else if (sessionParams.branch && sessionParams.table) {
          const params = new URLSearchParams({
            branch: sessionParams.branch,
            table: sessionParams.table,
          });
          const orgIdentifier = getSubdomainFromHost(window.location.host);
          if (orgIdentifier) params.set("org", orgIdentifier);

          const response = await fetch(
            `/api/v1/customer/entry/resolve?${params.toString()}`,
          );
          const result = await response.json();

          if (result.success) {
            setTableId(result.table.id);

            if (result.activeSessionId) {
              if (sessionData.sessionId === result.activeSessionId) {
                setPendingSessionId("");
                setRequirePasscode(false);
                setShowJoinDialog(false);
              } else {
                setPendingSessionId(result.activeSessionId);
                setRequirePasscode(result.requirePasscode || false);
                setShowJoinDialog(true);
              }
            } else {
              setShowGuestDialog(true);
            }
          } else {
            setResolveError(t("invalid_session_message"));
          }
        }
        // Handle QR code scanning (code parameter)
        else if (sessionParams.code) {
          const response = await fetch(
            `/api/v1/customer/session/check-code?code=${sessionParams.code}`,
          );
          const result = await response.json();

          if (result.success) {
            setTableId(result.tableId);

            if (result.activeSessionId) {
              if (sessionData.sessionId === result.activeSessionId) {
                setPendingSessionId("");
                setRequirePasscode(false);
                setShowJoinDialog(false);
              } else {
                // There's an active session - need to join it
                setPendingSessionId(result.activeSessionId);
                setRequirePasscode(result.requirePasscode || false);
                setShowJoinDialog(true);
              }
            } else {
              // New session from QR code - show guest count dialog
              setShowGuestDialog(true);
            }
          } else {
            setResolveError(t("invalid_session_message"));
          }
        }
      } catch (error) {
        console.error("Error resolving session:", error);
        setResolveError(t("join_failed"));
      } finally {
        setIsLoading(false);
      }
    };

    resolveSession();
  }, [
    sessionParams.branch,
    sessionParams.code,
    sessionParams.sessionId,
    sessionParams.table,
    sessionData.sessionId,
    t,
  ]);

  // Start new session (called when guest count dialog is submitted)
  const startSession = async () => {
    if (!tableId) return;
    if (!restaurantSettings) return;
    setStartSessionError(null);
    setIsStartingSession(true);

    try {
      const res = await fetch("/api/v1/customer/session/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          tableId,
          guests: guestCount,
          restaurantId: restaurantSettings.id,
        }),
      });
      const data = await res.json();

      if (data.success) {
        setSessionId(data.sessionId);
        localStorage.setItem(
          "guestCount",
          String(data.guestCount || guestCount),
        );
        setSessionPasscode(data.sessionCode || data.passcode || "");

        // Transition to passcode step within the same dialog
        setGuestDialogStep("passcode");

        // Update URL to use sessionId instead of code
        const currentUrl = new URL(window.location.href);
        currentUrl.searchParams.delete("code");
        currentUrl.searchParams.delete("tableId");
        currentUrl.searchParams.set("sessionId", data.sessionId);
        window.history.replaceState({}, "", currentUrl.toString());
      } else {
        setStartSessionError(t("start_session_failed"));
      }
    } catch (error) {
      console.error("Error starting session:", error);
      setStartSessionError(t("start_session_failed"));
    } finally {
      setIsStartingSession(false);
    }
  };

  // Join existing session
  const joinSession = async () => {
    if (!pendingSessionId) return;
    if (!restaurantSettings) return;

    if (requirePasscode && passcode.length !== CUSTOMER_SESSION_CODE_LENGTH) {
      setJoinError(t("invalid_passcode_error"));
      return;
    }

    setJoinError(null);
    setIsJoiningSession(true);

    try {
      const response = await fetch("/api/v1/customer/session/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: pendingSessionId,
          passcode: requirePasscode ? passcode : "default",
          restaurantId: restaurantSettings.id,
        }),
      });
      const data = await response.json();

      if (data.success) {
        setSessionId(data.sessionId);
        setShowJoinDialog(false);
        setPasscode("");
        setJoinError(null);

        // Update URL to use sessionId instead of code
        const currentUrl = new URL(window.location.href);
        currentUrl.searchParams.delete("code");
        currentUrl.searchParams.delete("tableId");
        currentUrl.searchParams.set("sessionId", data.sessionId);
        window.history.replaceState({}, "", currentUrl.toString());
      } else {
        if (
          data.error === "Invalid passcode" ||
          data.error === "Invalid session code"
        ) {
          setJoinError(t("invalid_passcode_error"));
        } else if (data.error === "Session is no longer active") {
          setJoinError(t("session_expired_message"));
        } else {
          setJoinError(t("join_failed"));
        }
      }
    } catch (error) {
      console.error("Error joining session:", error);
      setJoinError(t("join_failed"));
    } finally {
      setIsJoiningSession(false);
    }
  };

  const handleContinueToMenu = () => {
    setShowGuestDialog(false);
    setGuestDialogStep("guests");
    setStartSessionError(null);
    setPasscodeCopied(false);
  };

  const handleGuestDialogOpenChange = (open: boolean) => {
    if (!open) {
      setShowGuestDialog(false);
      setGuestDialogStep("guests");
      setStartSessionError(null);
      setPasscodeCopied(false);
    }
  };

  const handleJoinDialogOpenChange = (open: boolean) => {
    setShowJoinDialog(open);
    if (!open) {
      setPasscode("");
      setJoinError(null);
      setIsJoiningSession(false);
    }
  };

  const handleCopyPasscode = async () => {
    if (!sessionPasscode) return;

    try {
      await navigator.clipboard.writeText(sessionPasscode);
      setPasscodeCopied(true);
      window.setTimeout(() => setPasscodeCopied(false), 1500);
    } catch (error) {
      console.error("Failed to copy session passcode:", error);
    }
  };

  const handleSetView = useCallback(
    (view: ViewType, props?: ViewProps) => {
      const baseParams = new URLSearchParams();
      baseParams.set("view", view);

      if (activeSessionId) {
        baseParams.set("sessionId", activeSessionId);
      }

      if (activeTableNumber) {
        baseParams.set("tableNumber", activeTableNumber);
      }

      if (props) {
        Object.entries(props).forEach(([key, value]) => {
          if (value !== undefined && value !== null && value !== "") {
            baseParams.set(key, String(value));
          }
        });
      }

      switch (view) {
        case "menu":
          router.push(
            buildCustomerPath({
              locale,
              path: "menu",
              branchCode: activeBranchCode,
              searchParams: baseParams,
            }),
          );
          break;
        case "menuitemdetail":
          router.push(
            buildCustomerPath({
              locale,
              path: "menu/item",
              branchCode: activeBranchCode,
              searchParams: baseParams,
            }),
          );
          break;
        case "review":
          router.push(
            buildCustomerPath({
              locale,
              path: "review",
              branchCode: activeBranchCode,
              searchParams: baseParams,
            }),
          );
          break;
        case "history":
          router.push(
            buildCustomerPath({
              locale,
              path: "history",
              branchCode: activeBranchCode,
              searchParams: baseParams,
            }),
          );
          break;
        default:
          router.push(
            buildCustomerPath({
              locale,
              path: "menu",
              branchCode: activeBranchCode,
              searchParams: baseParams,
            }),
          );
      }
    },
    [activeBranchCode, activeSessionId, activeTableNumber, locale, router],
  );

  const placeSub = branchName && branchName !== companyName ? branchName : null;
  const scanAgain = (
    <button
      type="button"
      className={styles.primary}
      onClick={() => router.push(`/${locale}/`)}
    >
      <span className={styles.primaryLabel}>{t("scan_qr_again")}</span>
    </button>
  );

  if (contextLoading || isLoading) {
    return (
      <GuestPaperState
        locale={locale}
        brandColor={brandColor}
        busy
        title={t("loading")}
      />
    );
  }

  if (sessionData.sessionStatus === "invalid" || resolveError) {
    return (
      <GuestPaperState
        locale={locale}
        brandColor={brandColor}
        mark={<QrMark />}
        title={t("invalid_session")}
        message={resolveError ?? t("invalid_session_message")}
      >
        {scanAgain}
      </GuestPaperState>
    );
  }

  // Redirect to history page for expired/completed sessions
  if (sessionData.sessionStatus === "expired" && sessionParams.sessionId) {
    const historyUrl = new URLSearchParams();
    if (sessionData.sessionId)
      historyUrl.set("sessionId", sessionData.sessionId);
    router.push(
      buildCustomerPath({
        locale,
        path: "history",
        branchCode: activeBranchCode,
        searchParams: historyUrl,
      }),
    );

    return (
      <GuestPaperState
        locale={locale}
        brandColor={brandColor}
        busy
        title={t("redirecting_to_history")}
      />
    );
  }

  const placeCard = (
    <div className={styles.placeCard}>
      <p className={styles.placeKicker}>{t("welcome_greeting")}</p>
      <p className={styles.placeName}>{companyName}</p>
      {placeSub ? <p className={styles.placeSub}>{placeSub}</p> : null}
    </div>
  );

  return (
    <>
      <SmartMenu
        locale={locale}
        sessionId={activeSessionId}
        tableNumber={activeTableNumber}
        canAddItems={sessionData.canAddItems}
        brandColor={brandColor}
        currency={restaurantSettings?.currency}
        setView={handleSetView}
        restaurantId={restaurantSettings?.id || ""}
        restaurantName={companyName}
        branchName={branchName}
        logoUrl={restaurantSettings?.logoUrl}
        allowOrderNotes={restaurantSettings?.allowOrderNotes ?? true}
        timezone={restaurantSettings?.timezone}
        houseLocale={restaurantSettings?.defaultLocale}
        artwork={restaurantSettings?.menuArtwork}
        tagline={tagline}
      />

      {/* Seating: how many at the table, then the code for the others. */}
      <Dialog.Root open={showGuestDialog} onOpenChange={handleGuestDialogOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className={styles.overlay} />
          <Dialog.Content
            className={styles.sheet}
            lang={locale}
            aria-describedby={`seating-${guestDialogStep}-desc`}
            onPointerDownOutside={(event) => {
              if (isStartingSession) event.preventDefault();
            }}
            onEscapeKeyDown={(event) => {
              if (isStartingSession) event.preventDefault();
            }}
          >
            <span className={styles.grabber} aria-hidden="true" />
            {guestDialogStep === "guests" ? (
              <form
                className="contents"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!isStartingSession) void startSession();
                }}
              >
                <div className={styles.sheetBody}>
                  <div className={styles.seatingBody}>
                    <Dialog.Title className={styles.visuallyHidden}>
                      {companyName
                        ? t("welcome_place", { name: companyName })
                        : t("welcome_greeting")}
                    </Dialog.Title>
                    {placeCard}
                    <p className={styles.seatingQuestion} id="seating-count-label">
                      {t("guest_question")}
                    </p>
                    <p className={styles.seatingHint} id="seating-guests-desc">
                      {t("guest_hint")}
                    </p>
                    <div
                      className={styles.bigStepper}
                      role="group"
                      aria-labelledby="seating-count-label"
                    >
                      <button
                        type="button"
                        className={styles.bigStep}
                        aria-label={t("decrease_guests")}
                        onClick={() => setGuestCount((c) => Math.max(1, c - 1))}
                        disabled={guestCount <= 1 || isStartingSession}
                      >
                        −
                      </button>
                      <output className={styles.bigCount} aria-live="polite">
                        {guestCount}
                        <span className={styles.bigCountUnit}>
                          {t("guests_unit", { count: guestCount })}
                        </span>
                      </output>
                      <button
                        type="button"
                        className={styles.bigStep}
                        aria-label={t("increase_guests")}
                        onClick={() => setGuestCount((c) => Math.min(20, c + 1))}
                        disabled={guestCount >= 20 || isStartingSession}
                      >
                        ＋
                      </button>
                    </div>
                    {startSessionError ? (
                      <p className={styles.formError} role="alert">
                        {startSessionError}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className={styles.seatingFoot}>
                  <button
                    type="submit"
                    className={styles.primary}
                    disabled={isStartingSession}
                    aria-busy={isStartingSession}
                  >
                    <span className={styles.primaryLabel}>
                      {isStartingSession ? t("starting") : t("start_session")}
                    </span>
                  </button>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={isStartingSession}
                    >
                      {t("view_menu_only")}
                    </button>
                  </Dialog.Close>
                </div>
              </form>
            ) : (
              <>
                <div className={styles.sheetBody}>
                  <div className={styles.seatingBody}>
                    <Dialog.Title className={styles.seatingQuestion}>
                      {t("session_ready_title")}
                    </Dialog.Title>
                    <p className={styles.seatingHint} id="seating-passcode-desc">
                      {t("passcode_share_instructions")}
                    </p>
                    <div className={styles.stub}>
                      <p className={styles.stubLabel}>{t("table_passcode_label")}</p>
                      <p className={styles.stubCode}>{sessionPasscode}</p>
                    </div>
                    <p className={styles.seatingHint}>{t("passcode_instructions")}</p>
                  </div>
                </div>
                <div className={styles.seatingFoot}>
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={handleContinueToMenu}
                  >
                    <span className={styles.primaryLabel}>{t("start_ordering")}</span>
                  </button>
                  {sessionPasscode ? (
                    <button
                      type="button"
                      className={styles.secondary}
                      onClick={handleCopyPasscode}
                      aria-live="polite"
                    >
                      {passcodeCopied ? t("copied") : t("copy_passcode")}
                    </button>
                  ) : null}
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Joining a table that already started ordering. */}
      <Dialog.Root open={showJoinDialog} onOpenChange={handleJoinDialogOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className={styles.overlay} />
          <Dialog.Content
            className={styles.sheet}
            lang={locale}
            aria-describedby="seating-join-desc"
          >
            <span className={styles.grabber} aria-hidden="true" />
            <form
              className="contents"
              onSubmit={(event) => {
                event.preventDefault();
                if (!isJoiningSession) void joinSession();
              }}
            >
              <div className={styles.sheetBody}>
                <div className={styles.seatingBody}>
                  {placeCard}
                  <Dialog.Title className={styles.seatingQuestion}>
                    {t("join_session_title")}
                  </Dialog.Title>
                  <p className={styles.seatingHint} id="seating-join-desc">
                    {requirePasscode
                      ? t("join_session_description")
                      : t("join_open_description")}
                  </p>
                  {requirePasscode ? (
                    <input
                      type="text"
                      className={styles.codeInput}
                      inputMode="text"
                      autoCapitalize="characters"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      maxLength={CUSTOMER_SESSION_CODE_LENGTH}
                      placeholder={t("enter_passcode")}
                      aria-label={t("enter_passcode")}
                      aria-invalid={joinError ? true : undefined}
                      aria-describedby={joinError ? "seating-join-error" : "seating-join-ask"}
                      value={passcode}
                      onChange={(event) => {
                        setPasscode(sanitizeCustomerSessionCodeInput(event.target.value));
                        if (joinError) setJoinError(null);
                      }}
                      autoFocus
                    />
                  ) : null}
                  {joinError ? (
                    <p className={styles.formError} role="alert" id="seating-join-error">
                      {joinError}
                    </p>
                  ) : requirePasscode ? (
                    <p className={styles.seatingHint} id="seating-join-ask">
                      {t("ask_for_passcode_instruction")}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className={styles.seatingFoot}>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={
                    isJoiningSession ||
                    (requirePasscode &&
                      passcode.length !== CUSTOMER_SESSION_CODE_LENGTH)
                  }
                  aria-busy={isJoiningSession}
                >
                  <span className={styles.primaryLabel}>
                    {isJoiningSession ? t("joining") : t("join")}
                  </span>
                </button>
                <Dialog.Close asChild>
                  <button type="button" className={styles.secondary}>
                    {t("view_menu_only")}
                  </button>
                </Dialog.Close>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
