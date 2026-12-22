"use client";

import { useId, useState, type ChangeEvent, type ComponentProps } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import styles from "./auth.module.css";

interface PasswordInputProps extends Omit<ComponentProps<"input">, "type"> {
  label?: string;
  error?: string;
  showStrengthIndicator?: boolean;
  showRequirements?: boolean;
  confirmPassword?: string;
  onPasswordChange?: (password: string) => void;
}

// The same rules as `signupSchema`; nothing optional is listed as required.
const RULES = [
  { key: "minLength", met: (value: string) => value.length >= 8 },
  { key: "uppercase", met: (value: string) => /[A-Z]/.test(value) },
  { key: "lowercase", met: (value: string) => /[a-z]/.test(value) },
  { key: "number", met: (value: string) => /[0-9]/.test(value) },
] as const;

const STRENGTH = ["weak", "weak", "medium", "strong", "veryStrong"] as const;

function strengthOf(password: string): (typeof STRENGTH)[number] {
  const score =
    RULES.filter((rule) => rule.met(password)).length +
    (/[^A-Za-z0-9]/.test(password) ? 1 : 0);
  return STRENGTH[Math.max(score, 1) - 1];
}

export function PasswordInput({
  label,
  error,
  showStrengthIndicator = true,
  showRequirements = true,
  confirmPassword,
  onPasswordChange,
  className,
  value,
  onChange,
  id,
  ...props
}: PasswordInputProps) {
  const t = useTranslations("auth");
  const generated = useId();
  const fieldId = id ?? generated;
  const [visible, setVisible] = useState(false);
  // A form library may register the field without passing its value back. The
  // browser then keeps the text, and this copy only feeds the hints.
  const [typed, setTyped] = useState("");
  const password = String(value ?? typed);
  const compared =
    confirmPassword !== undefined && password !== "" && confirmPassword !== "";
  const matches = password === confirmPassword;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    setTyped(event.target.value);
    onChange?.(event);
    onPasswordChange?.(event.target.value);
  };

  return (
    <div className={cn(styles.theme, styles.field)}>
      {label && <label htmlFor={fieldId}>{label}</label>}
      <div className={styles.control}>
        <input
          {...props}
          id={fieldId}
          type={visible ? "text" : "password"}
          {...(value === undefined ? {} : { value })}
          onChange={handleChange}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${fieldId}-error ${fieldId}-rules`}
          className={cn(
            styles.input,
            styles.withLeft,
            styles.withRight,
            className,
          )}
        />
        <span className={styles.left} aria-hidden="true">
          <Lock className="h-4 w-4" />
        </span>
        <button
          type="button"
          onClick={() => setVisible((shown) => !shown)}
          className={styles.reveal}
          aria-label={t(visible ? "password.hide" : "password.show")}
          aria-pressed={visible}
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {error && (
        <p id={`${fieldId}-error`} className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
      {compared && !error && (
        <p
          className={matches ? styles.fieldOk : styles.fieldError}
          role="status"
        >
          {t(matches ? "password.passwordMatch" : "password.passwordMismatch")}
        </p>
      )}
      {showStrengthIndicator && password && (
        <p className={styles.hint}>
          {t("password.passwordStrength")}
          <strong>{t(`password.strength.${strengthOf(password)}`)}</strong>
        </p>
      )}
      {showRequirements && (
        <ul
          id={`${fieldId}-rules`}
          className={styles.rules}
          aria-label={t("password.requirements")}
        >
          {RULES.map((rule) => {
            const met = rule.met(password);
            return (
              <li key={rule.key} data-met={met}>
                <span aria-hidden="true">{met ? "✓" : "·"}</span>
                {t(`password.${rule.key}`)}
                {met && <span className="sr-only">{t("password.met")}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
