"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { OperatingHoursEditor } from "@/components/features/admin/dashboard/OperatingHoursEditor";
import { LOCALE_LABELS, locales, type AppLocale } from "@/i18n/locales";
import {
  OPENING_HOURS_DAYS,
  type OpeningHours,
} from "@/lib/utils/opening-hours";
import {
  categoryName,
  cleanBranchCode,
  englishHeadline,
  TEXT_KINDS,
  type SetupStep,
} from "./setup-form";
import { Field, SelectField, type StepProps } from "./setup-fields";
import styles from "./setup.module.css";

const COUNTRIES = ["JP", "VN", "SG"] as const;
const TIMEZONES = [
  { value: "Asia/Tokyo", key: "tokyo" },
  { value: "Asia/Ho_Chi_Minh", key: "hoChiMinh" },
  { value: "Asia/Singapore", key: "singapore" },
] as const;
const CURRENCIES = ["JPY", "VND", "SGD", "USD"];

export function CompanyStep({ form, update, problem }: StepProps) {
  const t = useTranslations("owner.setup");
  return (
    <div className={styles.fields}>
      <Field
        wide
        field="name"
        label={t("company.name")}
        value={form.name}
        onChange={(name) => update({ name })}
        problem={problem("name")}
        maxLength={100}
        autoComplete="organization"
      />
      <SelectField
        label={t("company.country")}
        value={form.country}
        onChange={(country) => update({ country })}
        options={COUNTRIES.map((value) => ({
          value,
          label: t(`countries.${value}`),
        }))}
      />
      <SelectField
        label={t("company.currency")}
        value={form.currency}
        onChange={(currency) => update({ currency })}
        options={CURRENCIES.map((value) => ({
          value,
          label: t(`currencies.${value}`),
        }))}
      />
      <SelectField
        label={t("company.timezone")}
        value={form.timezone}
        onChange={(timezone) => update({ timezone })}
        options={TIMEZONES.map(({ value, key }) => ({
          value,
          label: t(`timezones.${key}`),
        }))}
      />
      <Field
        optional
        field="phone"
        type="tel"
        autoComplete="tel"
        label={t("company.phone")}
        value={form.phone}
        onChange={(phone) => update({ phone })}
        problem={problem("phone")}
      />
      <Field
        optional
        wide
        field="address"
        label={t("company.address")}
        value={form.address}
        onChange={(address) => update({ address })}
        problem={problem("address")}
        hint={t("company.addressHint")}
        maxLength={500}
        autoComplete="street-address"
      />
      <Field
        optional
        wide
        field="email"
        type="email"
        autoComplete="email"
        label={t("company.email")}
        value={form.email}
        onChange={(email) => update({ email })}
        problem={problem("email")}
      />
    </div>
  );
}

/** Runs of days that share the same hours, such as "T2–T6 11:00–22:00". */
export function hoursSummary(
  hours: OpeningHours,
  day: (key: string) => string,
  closed: string,
): string[] {
  const text = OPENING_HOURS_DAYS.map((key) => {
    const value = hours[key];
    return !value.isOpen || value.isClosed
      ? closed
      : `${value.openTime}–${value.closeTime}`;
  });
  const lines: string[] = [];
  for (let start = 0; start < text.length; ) {
    let end = start;
    while (end + 1 < text.length && text[end + 1] === text[start]) end += 1;
    const days =
      start === end
        ? day(OPENING_HOURS_DAYS[start])
        : `${day(OPENING_HOURS_DAYS[start])}–${day(OPENING_HOURS_DAYS[end])}`;
    lines.push(`${days} ${text[start]}`);
    start = end + 1;
  }
  return lines;
}

function useHoursSummary(hours: OpeningHours): string[] {
  const t = useTranslations("owner.setup");
  return hoursSummary(
    hours,
    (key) => t(`hours.days.${key}`),
    t("hours.closed"),
  );
}

export function BranchStep({ form, update, problem }: StepProps) {
  const t = useTranslations("owner.setup");
  const summary = useHoursSummary(form.opening_hours);
  return (
    <div className={styles.fields}>
      <Field
        wide
        field="branch_name"
        label={t("branch.name")}
        value={form.branch_name}
        onChange={(branch_name) => update({ branch_name })}
        problem={problem("branch_name")}
        hint={t("branch.nameHint")}
        maxLength={100}
      />
      <Field
        wide
        field="branch_address"
        label={t("branch.address")}
        value={form.branch_address}
        onChange={(branch_address) => update({ branch_address })}
        problem={problem("branch_address")}
        maxLength={500}
        autoComplete="street-address"
      />
      <Field
        optional
        field="branch_phone"
        type="tel"
        label={t("branch.phone")}
        value={form.branch_phone}
        onChange={(branch_phone) => update({ branch_phone })}
        problem={problem("branch_phone")}
      />
      <Field
        optional
        field="branch_email"
        type="email"
        label={t("branch.email")}
        value={form.branch_email}
        onChange={(branch_email) => update({ branch_email })}
        problem={problem("branch_email")}
      />
      <SelectField
        label={t("branch.language")}
        value={form.default_language}
        onChange={(value) => update({ default_language: value as AppLocale })}
        options={locales.map((value) => ({
          value,
          label: LOCALE_LABELS[value],
        }))}
      />
      <Field
        field="tax"
        type="number"
        inputMode="decimal"
        min={0}
        max={100}
        step={0.1}
        suffix="%"
        label={t("branch.tax")}
        value={form.tax}
        onChange={(tax) => update({ tax })}
        problem={problem("tax")}
        hint={t("branch.taxHint")}
      />
      <Field
        wide
        field="branch_code"
        label={t("branch.code")}
        value={form.branch_code}
        onChange={(branch_code) => update({ branch_code })}
        onBlur={() =>
          update({ branch_code: cleanBranchCode(form.branch_code) })
        }
        problem={problem("branch_code")}
        hint={t("branch.codeHint")}
        autoCapitalize="none"
        spellCheck={false}
        maxLength={50}
      />
      <details className={styles.more} data-field="opening_hours" tabIndex={-1}>
        <summary>
          <span>{t("branch.hours")}</span>
          <span>{summary.join(" · ")}</span>
          {problem("opening_hours") ? (
            <strong>{problem("opening_hours")}</strong>
          ) : null}
        </summary>
        <OperatingHoursEditor
          surface="controlDark"
          value={form.opening_hours}
          onChange={(opening_hours) => update({ opening_hours })}
        />
      </details>
    </div>
  );
}

function ReviewSection({
  title,
  step,
  goTo,
  children,
}: {
  title: string;
  step: SetupStep;
  goTo: StepProps["goTo"];
  children: ReactNode;
}) {
  const t = useTranslations("owner.setup");
  return (
    <section className={styles.review}>
      <header>
        <h3>{title}</h3>
        <button
          type="button"
          className={styles.link}
          onClick={() => goTo(step)}
          aria-label={t("review.changeSection", { section: title })}
        >
          {t("review.change")}
        </button>
      </header>
      <dl>{children}</dl>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  const t = useTranslations("owner.setup");
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {children || <span className={styles.muted}>{t("review.empty")}</span>}
      </dd>
    </div>
  );
}

export function ReviewStep({ form, goTo, locale }: StepProps) {
  const t = useTranslations("owner.setup");
  const summary = useHoursSummary(form.opening_hours);
  const headline = englishHeadline(form);
  const [allText, setAllText] = useState(false);
  const written = TEXT_KINDS.flatMap((kind) =>
    locales
      .map((language) => ({
        kind,
        language,
        text: form[`${kind}_${language}`].trim(),
      }))
      .filter((item) => item.text),
  );
  return (
    <div className={styles.reviews}>
      <ReviewSection
        title={t("steps.company.label")}
        step="company"
        goTo={goTo}
      >
        <Row label={t("company.name")}>{form.name}</Row>
        <Row label={t("company.region")}>
          {[...COUNTRIES].includes(form.country as (typeof COUNTRIES)[number])
            ? t(`countries.${form.country}`)
            : form.country}{" "}
          · {form.currency} · {form.timezone}
        </Row>
        <Row label={t("company.contact")}>
          {[form.phone, form.email, form.address].filter(Boolean).join(" · ")}
        </Row>
      </ReviewSection>
      <ReviewSection title={t("steps.branch.label")} step="branch" goTo={goTo}>
        <Row label={t("branch.name")}>{form.branch_name}</Row>
        <Row label={t("branch.address")}>{form.branch_address}</Row>
        <Row label={t("branch.hours")}>{summary.join(" · ")}</Row>
        <Row label={t("branch.contact")}>
          {[form.branch_phone, form.branch_email].filter(Boolean).join(" · ")}
        </Row>
        <Row label={t("branch.tax")}>{form.tax}%</Row>
        <Row label={t("branch.language")}>
          {LOCALE_LABELS[form.default_language]}
        </Row>
      </ReviewSection>
      <ReviewSection title={t("steps.brand.label")} step="brand" goTo={goTo}>
        <Row label={t("brand.categories")}>
          {form.categories
            .map((category) => categoryName(category, locale))
            .join(", ")}
        </Row>
        <Row label={t("text.englishHeadline")}>
          {headline.text}
          {headline.fromBranchName ? (
            <small>{t("review.headlineFromName")}</small>
          ) : null}
        </Row>
        {written.length ? (
          <Row label={t("review.pageWords")}>
            <button
              type="button"
              className={styles.link}
              aria-expanded={allText}
              onClick={() => setAllText(!allText)}
            >
              {allText
                ? t("review.hideWords")
                : t("review.showWords", { count: written.length })}
            </button>
            {allText
              ? written.map(({ kind, language, text }) => (
                  <p key={`${kind}${language}`} lang={language}>
                    <small lang={locale}>
                      {t(`text.${kind}`)} · {LOCALE_LABELS[language]}
                    </small>
                    {text}
                  </p>
                ))
              : null}
          </Row>
        ) : null}
      </ReviewSection>
      <p className={styles.muted}>{t("review.nothingElse")}</p>
    </div>
  );
}
