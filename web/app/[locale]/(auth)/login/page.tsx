"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { Loader2, Mail } from "lucide-react";
import Link from "next/link";
import {
  AuthCard,
  AuthNotice,
  Captcha,
  FormField,
  PasswordInput,
  authStyles,
  type CaptchaHandle,
} from "@/components/auth";
import { signInErrorKey } from "@/components/auth/auth-errors";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const captcha = useRef<CaptchaHandle>(null);
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("auth");
  const locale = useLocale();
  const reason = searchParams.get("reason");

  const updateCaptcha = useCallback((token: string | null) => {
    setCaptchaToken(token);
    if (token)
      setErrorKey((current) =>
        current === "captchaRequired" ? null : current,
      );
  }, []);

  const refuse = (key: string) => {
    setErrorKey(key);
    setLoading(false);
    captcha.current?.reset();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setErrorKey(null);
    if (!captchaToken) {
      setErrorKey("captchaRequired");
      return;
    }
    setLoading(true);

    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, captchaToken }),
      });
      const data = (await response.json().catch(() => null)) as {
        redirectUrl?: string;
        twoFactorRequired?: boolean;
      } | null;

      if (response.status === 403 && data?.redirectUrl) {
        // Not approved yet. The time tells the owner this was a real check.
        const target = new URL(data.redirectUrl, window.location.origin);
        target.searchParams.set("checked", String(Date.now()));
        window.location.href = target.toString();
        return;
      }
      if (!response.ok) {
        refuse(signInErrorKey(response.status));
        return;
      }
      if (data?.twoFactorRequired) {
        router.push(data.redirectUrl || `/${locale}/two-factor`);
      } else {
        // A full load, so the new session reaches every server component.
        window.location.href = data?.redirectUrl || `/${locale}/control`;
      }
    } catch {
      refuse("validation.networkError");
    }
  };

  return (
    <AuthCard title={t("title.login")} description={t("subtitle.login")}>
      {reason === "expired" && !errorKey && (
        <AuthNotice tone="wait">{t("session.expired")}</AuthNotice>
      )}
      <form onSubmit={handleSubmit} className={authStyles.stack}>
        {errorKey && <AuthNotice tone="error">{t(errorKey)}</AuthNotice>}
        <FormField
          label={t("emailLabel")}
          type="email"
          name="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          leftIcon={<Mail className="h-4 w-4" />}
        />
        <PasswordInput
          label={t("passwordLabel")}
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          showStrengthIndicator={false}
          showRequirements={false}
        />
        <div className={authStyles.end}>
          <Link href={`/${locale}/forgot-password`} className={authStyles.link}>
            {t("forgotPassword")}
          </Link>
        </div>
        <Captcha ref={captcha} onChange={updateCaptcha} />
        <button type="submit" className={authStyles.primary} disabled={loading}>
          {loading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t(loading ? "loggingIn" : "loginButton")}
        </button>
      </form>
      <div className={authStyles.divider}>
        <p className={authStyles.row}>
          {t("noAccount")}
          <Link href={`/${locale}/signup`} className={authStyles.link}>
            {t("signUp")}
          </Link>
        </p>
        <p className={authStyles.hint} style={{ textAlign: "center" }}>
          {t("info.statusBySignIn")}
        </p>
      </div>
    </AuthCard>
  );
}
