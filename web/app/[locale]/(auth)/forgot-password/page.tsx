"use client";

import { useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { Loader2, Mail } from "lucide-react";
import Link from "next/link";
import {
  AuthCard,
  AuthNotice,
  Captcha,
  FormField,
  authStyles,
  type CaptchaHandle,
} from "@/components/auth";

export default function ForgotPasswordPage() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const captcha = useRef<CaptchaHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setErrorKey(captchaToken ? null : "captchaRequired");
    if (!captchaToken) return;
    setLoading(true);
    let failure: string | null = null;
    try {
      const response = await fetch("/api/v1/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, captchaToken, locale }),
      });
      if (response.ok) setSent(true);
      else if (response.status === 429) failure = "error.tooManyAttempts";
      else
        failure =
          response.status === 400 ? "captchaInvalid" : "error.forgotPassword";
    } catch {
      failure = "validation.networkError";
    }
    setErrorKey(failure);
    setLoading(false);
    captcha.current?.reset();
  };

  return (
    <AuthCard
      title={t("title.forgotPassword")}
      description={sent ? undefined : t("subtitle.forgotPassword")}
    >
      {sent ? (
        <AuthNotice tone="ok">{t("success.emailSentDescription")}</AuthNotice>
      ) : (
        <form onSubmit={handleSubmit} className={authStyles.stack}>
          {errorKey && <AuthNotice tone="error">{t(errorKey)}</AuthNotice>}
          <FormField
            label={t("emailLabel")}
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            leftIcon={<Mail className="h-4 w-4" />}
          />
          <Captcha ref={captcha} onChange={setCaptchaToken} />
          <button
            type="submit"
            className={authStyles.primary}
            disabled={loading}
          >
            {loading && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            {t(loading ? "sending" : "sendResetLink")}
          </button>
        </form>
      )}
      <p className={authStyles.row}>
        <Link href={`/${locale}/login`} className={authStyles.link}>
          {t("pendingApproval.backToLogin")}
        </Link>
      </p>
    </AuthCard>
  );
}
