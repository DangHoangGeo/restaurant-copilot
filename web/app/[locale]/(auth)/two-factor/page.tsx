"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Loader2, Shield } from "lucide-react";
import { AuthCard, AuthNotice, FormField, authStyles } from "@/components/auth";
import { twoFactorErrorKey } from "@/components/auth/auth-errors";

export default function TwoFactorPage() {
  const [code, setCode] = useState("");
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const t = useTranslations("auth");
  const locale = useLocale();

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setErrorKey(null);
    try {
      const response = await fetch("/api/v1/auth/two-factor/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.replace(/\s/g, "") }),
      });
      if (!response.ok) {
        setErrorKey(twoFactorErrorKey(response.status, await response.text()));
        setLoading(false);
        return;
      }
      const data = (await response.json()) as { redirectUrl?: string };
      window.location.href = data.redirectUrl || `/${locale}/control`;
    } catch {
      setErrorKey("validation.networkError");
      setLoading(false);
    }
  };

  return (
    <AuthCard
      title={t("title.twoFactor")}
      description={t("subtitle.twoFactor")}
    >
      <form onSubmit={handleSubmit} className={authStyles.stack}>
        {errorKey && <AuthNotice tone="error">{t(errorKey)}</AuthNotice>}
        <FormField
          label={t("otpLabel")}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          required
          leftIcon={<Shield className="h-4 w-4" />}
        />
        <button type="submit" className={authStyles.primary} disabled={loading}>
          {loading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t(loading ? "verifying" : "verifyOtpButton")}
        </button>
      </form>
      <p className={authStyles.row}>
        <Link href={`/${locale}/login`} className={authStyles.link}>
          {t("pendingApproval.backToLogin")}
        </Link>
      </p>
    </AuthCard>
  );
}
