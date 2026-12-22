"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { clientLogger } from "@/lib/client-logger";
import {
  AuthCard,
  AuthNotice,
  PasswordInput,
  authStyles,
} from "@/components/auth";

type Stage = "checking" | "ready" | "signedOut" | "done";

export default function UpdatePasswordPage() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [stage, setStage] = useState<Stage>("checking");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      let signedIn = false;
      try {
        const { data, error } = await createClient().auth.getSession();
        signedIn = Boolean(data.session) && !error;
        if (error) {
          await clientLogger.error(
            "update-password",
            "Error checking session",
            { error: error.message },
          );
        }
      } catch {
        // Treated as signed out: the person can ask for a new link.
      }
      if (active) setStage(signedIn ? "ready" : "signedOut");
    };
    void checkSession();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    if (newPassword.length < 8) return setErrorKey("passwordTooShort");
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(newPassword))
      return setErrorKey("validation.passwordRequirements");
    if (newPassword !== confirmPassword) return setErrorKey("passwordMismatch");
    setErrorKey(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        setErrorKey("error.passwordNotUpdated");
      } else {
        // A recovery link must not stand in for sign-in: the person signs in
        // again, with their second factor when they have one.
        await supabase.auth.signOut();
        setStage("done");
      }
    } catch {
      setErrorKey("validation.networkError");
    }
    setLoading(false);
  };

  return (
    <AuthCard
      title={t("title.updatePassword")}
      description={stage === "ready" ? t("subtitle.updatePassword") : undefined}
    >
      {stage === "checking" && (
        <AuthNotice tone="wait">{t("info.pleaseWait")}</AuthNotice>
      )}
      {stage === "signedOut" && (
        <>
          <AuthNotice tone="error">{t("error.recoveryExpired")}</AuthNotice>
          <Link
            href={`/${locale}/forgot-password`}
            className={authStyles.primary}
          >
            {t("sendResetLink")}
          </Link>
        </>
      )}
      {stage === "done" && (
        <>
          <AuthNotice tone="ok">{t("success.passwordUpdated")}</AuthNotice>
          <Link href={`/${locale}/login`} className={authStyles.primary}>
            {t("loginButton")}
          </Link>
        </>
      )}
      {stage === "ready" && (
        <form onSubmit={handleSubmit} className={authStyles.stack}>
          {errorKey && <AuthNotice tone="error">{t(errorKey)}</AuthNotice>}
          <PasswordInput
            label={t("password.newPassword")}
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            required
            showStrengthIndicator={false}
          />
          <PasswordInput
            label={t("password.confirmPassword")}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
            showStrengthIndicator={false}
            showRequirements={false}
            confirmPassword={newPassword}
          />
          <button
            type="submit"
            className={authStyles.primary}
            disabled={loading}
          >
            {loading && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            {t(loading ? "password.updating" : "password.update")}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
