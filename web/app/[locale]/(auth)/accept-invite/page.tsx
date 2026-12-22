"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import {
  AuthCard,
  AuthNotice,
  FormField,
  PasswordInput,
  authStyles,
} from "@/components/auth";

// Token is passed as ?token=<hex> in the invite URL
export default function AcceptInvitePage() {
  const searchParams = useSearchParams();
  const locale = useLocale();
  const t = useTranslations("auth");

  const token = searchParams.get("token") ?? "";

  // Form state
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Page state
  const [isNewUser, setIsNewUser] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkingToken, setCheckingToken] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("");
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [success, setSuccess] = useState(false);

  // Validate the token on mount and determine if the user needs to create an account
  useEffect(() => {
    if (!token) {
      setCheckingToken(false);
      return;
    }

    async function validateToken() {
      try {
        // We use a lightweight endpoint to validate the token and learn the email
        const res = await fetch(
          `/api/v1/auth/accept-invite/validate?token=${encodeURIComponent(token)}`,
        );
        if (res.ok) {
          const data = await res.json();
          setTokenValid(true);
          setInviteEmail(data.email ?? "");
          setInviteRole(data.role ?? "");
          setIsNewUser(data.is_new_user ?? true);
        } else {
          setTokenValid(false);
          setCheckFailed(res.status === 429 || res.status >= 500);
        }
      } catch {
        // Losing the connection says nothing about the invite.
        setCheckFailed(true);
      } finally {
        setCheckingToken(false);
      }
    }

    validateToken();
  }, [token]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorKey(null);

    if (isNewUser) {
      if (!name.trim()) {
        setErrorKey("nameRequired");
        return;
      }
      if (password !== confirmPassword) {
        setErrorKey("passwordMismatch");
        return;
      }
      if (password.length < 8) {
        setErrorKey("passwordTooShort");
        return;
      }
    }

    setLoading(true);

    try {
      const body: Record<string, string> = { token };
      if (isNewUser) {
        body.name = name;
        body.password = password;
      }

      const res = await fetch("/api/v1/auth/accept-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        setErrorKey(
          res.status === 400 ? "error.inviteRefused" : "error.unavailable",
        );
        return;
      }

      setSuccess(true);
    } catch {
      setErrorKey("validation.networkError");
    } finally {
      setLoading(false);
    }
  };

  const continueLink = (
    <Link href={`/${locale}/login`} className={authStyles.primary}>
      {t("signIn")}
    </Link>
  );

  if (checkingToken) {
    return (
      <AuthCard title={t("acceptInvite.title")}>
        <AuthNotice tone="wait">{t("acceptInvite.validating")}</AuthNotice>
      </AuthCard>
    );
  }

  if (checkFailed) {
    return (
      <AuthCard title={t("acceptInvite.title")}>
        <AuthNotice tone="error">{t("validation.networkError")}</AuthNotice>
        <button
          type="button"
          className={authStyles.primary}
          onClick={() => window.location.reload()}
        >
          {t("session.retry")}
        </button>
      </AuthCard>
    );
  }

  if (!token || !tokenValid) {
    return (
      <AuthCard title={t("acceptInvite.title")}>
        <AuthNotice tone="error">
          {t("acceptInvite.invalidToken")}{" "}
          {t("acceptInvite.invalidTokenDescription")}
        </AuthNotice>
        {continueLink}
      </AuthCard>
    );
  }

  if (success) {
    return (
      <AuthCard title={t("acceptInvite.successTitle")}>
        <AuthNotice tone="ok">{t("acceptInvite.readyToSignIn")}</AuthNotice>
        {continueLink}
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("acceptInvite.title")}>
      <dl className={authStyles.facts}>
        <div>
          <dt>{t("acceptInvite.invitedAs")}</dt>
          <dd>{inviteEmail}</dd>
        </div>
        {inviteRole && t.has(`acceptInvite.roles.${inviteRole}`) && (
          <div>
            <dt>{t("acceptInvite.role")}</dt>
            <dd>{t(`acceptInvite.roles.${inviteRole}`)}</dd>
          </div>
        )}
      </dl>
      <form onSubmit={handleSubmit} className={authStyles.stack}>
        {errorKey && <AuthNotice tone="error">{t(errorKey)}</AuthNotice>}
        {isNewUser ? (
          <>
            <FormField
              label={t("name")}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              autoComplete="name"
            />
            <PasswordInput
              label={t("passwordLabel")}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              autoComplete="new-password"
              showStrengthIndicator={false}
            />
            <PasswordInput
              label={t("confirmPasswordLabel")}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              autoComplete="new-password"
              showStrengthIndicator={false}
              showRequirements={false}
              confirmPassword={password}
            />
          </>
        ) : (
          <p className={authStyles.hint}>
            {t("acceptInvite.existingUserNote")}
          </p>
        )}
        <button type="submit" className={authStyles.primary} disabled={loading}>
          {loading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t(
            loading
              ? "acceptInvite.accepting"
              : isNewUser
                ? "acceptInvite.createAndAccept"
                : "acceptInvite.accept",
          )}
        </button>
      </form>
    </AuthCard>
  );
}
