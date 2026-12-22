"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { AuthCard, AuthNotice, authStyles } from "@/components/auth";

export default function VerifyEmailPage() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const usable = Boolean(token) && searchParams.get("type") === "signup";
  const [status, setStatus] = useState<"verifying" | "success" | "error">(
    usable ? "verifying" : "error",
  );

  useEffect(() => {
    if (!usable || !token) return;
    let active = true;
    createClient()
      .auth.verifyOtp({ token_hash: token, type: "signup" })
      .then(
        ({ error }) => active && setStatus(error ? "error" : "success"),
        () => active && setStatus("error"),
      );
    return () => {
      active = false;
    };
  }, [token, usable]);

  return (
    <AuthCard title={t("title.verifyEmail")}>
      {status === "verifying" && (
        <AuthNotice tone="wait">{t("info.pleaseWait")}</AuthNotice>
      )}
      {status === "success" && (
        <AuthNotice tone="ok">{t("info.emailAlreadyVerified")}</AuthNotice>
      )}
      {status === "error" && (
        <AuthNotice tone="error">{t("error.verificationFailed")}</AuthNotice>
      )}
      {status !== "verifying" && (
        <Link href={`/${locale}/login`} className={authStyles.primary}>
          {t("loginButton")}
        </Link>
      )}
    </AuthCard>
  );
}
