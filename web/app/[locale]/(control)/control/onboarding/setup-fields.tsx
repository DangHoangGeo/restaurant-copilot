"use client";

import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { AppLocale } from "@/i18n/locales";
import type { SetupForm, SetupStep } from "./setup-form";
import styles from "./setup.module.css";

export type SetText = (field: keyof SetupForm, value: string) => void;

export interface StepProps {
  form: SetupForm;
  locale: AppLocale;
  update: (changes: Partial<SetupForm>) => void;
  /** Translated problem for a field, once the owner has tried to continue. */
  problem: (field: keyof SetupForm) => string | undefined;
  goTo: (step: SetupStep) => void;
}

interface FieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  label: string;
  field: keyof SetupForm;
  value: string;
  onChange: (value: string) => void;
  problem?: string;
  hint?: string;
  optional?: boolean;
  suffix?: string;
  rows?: number;
  wide?: boolean;
}

export function Field({
  label,
  field,
  value,
  onChange,
  problem,
  hint,
  optional,
  suffix,
  rows,
  wide,
  ...input
}: FieldProps) {
  const t = useTranslations("owner.setup");
  const id = useId();
  const noteId = `${id}-note`;
  const shared = {
    id,
    value,
    "data-field": field,
    "aria-invalid": problem ? true : undefined,
    "aria-describedby": problem || hint ? noteId : undefined,
  } as const;
  return (
    <div className={styles.field} data-wide={wide || undefined}>
      <label htmlFor={id}>
        {label} {optional ? <small>{t("optional")}</small> : null}
      </label>
      {rows ? (
        <textarea
          {...shared}
          rows={rows}
          maxLength={input.maxLength}
          placeholder={input.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <span className={styles.control}>
          <input
            {...input}
            {...shared}
            onChange={(event) => onChange(event.target.value)}
          />
          {suffix ? <span aria-hidden="true">{suffix}</span> : null}
        </span>
      )}
      {problem || hint ? (
        <p id={noteId} data-problem={problem ? true : undefined}>
          {problem ?? hint}
        </p>
      ) : null}
    </div>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  // Keep a value chosen elsewhere, such as another timezone, instead of hiding it.
  const known = options.some((option) => option.value === value)
    ? options
    : [{ value, label: value }, ...options];
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {known.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Notice({
  tone,
  children,
}: {
  tone: "error" | "info";
  children: ReactNode;
}) {
  return (
    <div
      className={styles.notice}
      data-tone={tone}
      role={tone === "error" ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
