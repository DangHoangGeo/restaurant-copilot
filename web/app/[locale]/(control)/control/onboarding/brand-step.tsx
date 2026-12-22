"use client";

import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { useTranslations } from "next-intl";
import { Check, ImagePlus, Loader2, Plus, Sparkles } from "lucide-react";
import { LOCALE_LABELS, locales, type AppLocale } from "@/i18n/locales";
import {
  createCustomerThemeProperties,
  PROFESSIONAL_RESTAURANT_PALETTES,
} from "@/lib/utils/colors";
import type { AiSuggestion } from "./ai-suggestion";
import {
  categoryName,
  sameCategory,
  STARTER_CATEGORIES,
  TEXT_KINDS,
  typedCategory,
  type SetupCategory,
  type TextKind,
} from "./setup-form";
import { Field, Notice, type StepProps } from "./setup-fields";
import styles from "./setup.module.css";

const TEXT_LIMITS: Record<TextKind, { max: number; rows?: number }> = {
  hero_title: { max: 100 },
  hero_subtitle: { max: 200, rows: 2 },
  owner_story: { max: 1000, rows: 5 },
  description: { max: 1000, rows: 3 },
};

export interface BrandStepProps extends StepProps {
  logo: {
    status: "idle" | "uploading" | "failed";
    upload: (file: File) => void;
  };
  ai: {
    status: "idle" | "working" | "failed";
    suggestion: AiSuggestion | null;
    ask: () => void;
    dismiss: () => void;
  };
}

function Preview({ form, locale }: Pick<StepProps, "form" | "locale">) {
  const t = useTranslations("owner.setup");
  return (
    <figure
      className={styles.preview}
      style={createCustomerThemeProperties(form.brand_color) as CSSProperties}
    >
      <figcaption>{t("brand.preview")}</figcaption>
      <div>
        <span className={styles.logo}>
          {form.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.logo_url} alt="" />
          ) : (
            <b aria-hidden="true">
              {form.name.trim().slice(0, 1).toUpperCase()}
            </b>
          )}
        </span>
        <strong>
          {form[`hero_title_${locale}`] || form.branch_name || form.name}
        </strong>
        <p>{form[`hero_subtitle_${locale}`]}</p>
        <ul>
          {form.categories.slice(0, 4).map((category) => (
            <li key={categoryName(category, "vi")}>
              {categoryName(category, locale)}
            </li>
          ))}
        </ul>
        <i>{t("brand.order")}</i>
      </div>
    </figure>
  );
}

function Categories({
  form,
  locale,
  update,
  extra,
}: Pick<StepProps, "form" | "locale" | "update"> & { extra: SetupCategory[] }) {
  const t = useTranslations("owner.setup");
  const [draft, setDraft] = useState("");
  const chosen = (category: SetupCategory) =>
    form.categories.some((item) => sameCategory(item, category));
  const choices = [...STARTER_CATEGORIES, ...extra, ...form.categories].reduce<
    SetupCategory[]
  >(
    (list, category) =>
      list.some((item) => sameCategory(item, category))
        ? list
        : [...list, category],
    [],
  );
  const toggle = (category: SetupCategory) =>
    update({
      categories: chosen(category)
        ? form.categories.filter((item) => !sameCategory(item, category))
        : [...form.categories, category],
    });
  const add = () => {
    if (!draft.trim()) return;
    const typed = typedCategory(draft, locale);
    const known = choices.find((item) => sameCategory(item, typed)) ?? typed;
    if (!chosen(known)) update({ categories: [...form.categories, known] });
    setDraft("");
  };
  const untranslated = form.categories.some(
    (category) => !category.name_en || !category.name_ja || !category.name_vi,
  );
  return (
    <fieldset className={styles.group} data-field="categories" tabIndex={-1}>
      <legend>{t("brand.categories")}</legend>
      <p>{t("brand.categoriesHint")}</p>
      <div className={styles.chips}>
        {choices.map((category) => (
          <button
            key={categoryName(category, "vi")}
            type="button"
            aria-pressed={chosen(category)}
            onClick={() => toggle(category)}
          >
            {chosen(category) ? (
              <Check aria-hidden="true" />
            ) : (
              <Plus aria-hidden="true" />
            )}
            {categoryName(category, locale)}
          </button>
        ))}
      </div>
      <div className={styles.add}>
        <input
          value={draft}
          maxLength={100}
          aria-label={t("brand.addCategoryLabel")}
          placeholder={t("brand.addCategoryLabel")}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event: KeyboardEvent) => {
            // Enter also confirms Japanese and Vietnamese typing; wait for that.
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            add();
          }}
        />
        <button
          type="button"
          className={styles.secondary}
          onClick={add}
          disabled={!draft.trim()}
        >
          {t("brand.addCategory")}
        </button>
      </div>
      {untranslated ? <p>{t("brand.untranslated")}</p> : null}
    </fieldset>
  );
}

function Suggestions({
  form,
  language,
  update,
  ai,
}: { language: AppLocale } & Pick<BrandStepProps, "form" | "update" | "ai">) {
  const t = useTranslations("owner.setup");
  const suggestion = ai.suggestion;
  if (!suggestion) return null;
  const words = TEXT_KINDS.map((kind) => ({
    kind,
    text: suggestion.text[`${kind}_${language}`] ?? "",
  })).filter((item) => item.text);
  return (
    <div className={styles.suggestion} role="group" aria-label={t("ai.title")}>
      <p>{t("ai.drafts")}</p>
      {suggestion.looks.length ? (
        <div className={styles.looks}>
          {suggestion.looks.map((look, index) => (
            <button
              key={look.id}
              type="button"
              aria-pressed={
                form.brand_color === look.brand_color &&
                (!look.logo_url || form.logo_url === look.logo_url)
              }
              onClick={() =>
                update({
                  brand_color: look.brand_color,
                  ...(look.logo_url ? { logo_url: look.logo_url } : {}),
                })
              }
            >
              <span
                className={styles.logo}
                style={{
                  background: look.logo_url ? "#fff" : look.brand_color,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {look.logo_url ? <img src={look.logo_url} alt="" /> : null}
              </span>
              {t("ai.look", { number: index + 1 })}
            </button>
          ))}
        </div>
      ) : null}
      {words.map(({ kind, text }) => (
        <p key={kind}>
          <small>{t(`text.${kind}`)}</small>
          <span lang={language}>{text}</span>
        </p>
      ))}
      <div className={styles.actions}>
        {words.length ? (
          <button
            type="button"
            className={styles.secondary}
            onClick={() =>
              update(
                Object.fromEntries(
                  words.map(({ kind, text }) => [`${kind}_${language}`, text]),
                ),
              )
            }
          >
            {t("ai.use", { language: LOCALE_LABELS[language] })}
          </button>
        ) : null}
        <button type="button" className={styles.link} onClick={ai.dismiss}>
          {t("ai.dismiss")}
        </button>
      </div>
    </div>
  );
}

export function BrandStep({
  form,
  locale,
  update,
  problem,
  logo,
  ai,
}: BrandStepProps) {
  const t = useTranslations("owner.setup");
  const file = useRef<HTMLInputElement>(null);
  const [language, setLanguage] = useState<AppLocale>(locale);
  const custom = !PROFESSIONAL_RESTAURANT_PALETTES.some(
    (palette) => palette.brand_color === form.brand_color.toLowerCase(),
  );
  const hasStory = locales.some((value) => form[`owner_story_${value}`].trim());
  return (
    <div className={styles.brand}>
      <div className={styles.stack}>
        <Categories
          form={form}
          locale={locale}
          update={update}
          extra={ai.suggestion?.categories ?? []}
        />

        <fieldset
          className={styles.group}
          data-field="brand_color"
          tabIndex={-1}
        >
          <legend>{t("brand.color")}</legend>
          <div className={styles.swatches}>
            {PROFESSIONAL_RESTAURANT_PALETTES.map((palette, index) => (
              <button
                key={palette.brand_color}
                type="button"
                style={{ background: palette.brand_color }}
                aria-label={t("brand.colorChoice", { number: index + 1 })}
                aria-pressed={
                  form.brand_color.toLowerCase() === palette.brand_color
                }
                onClick={() => update({ brand_color: palette.brand_color })}
              >
                <Check aria-hidden="true" />
              </button>
            ))}
            <label data-chosen={custom || undefined}>
              <input
                type="color"
                value={form.brand_color}
                onChange={(event) =>
                  update({ brand_color: event.target.value })
                }
              />
              {t("brand.ownColor")}
            </label>
          </div>
        </fieldset>

        <div
          className={styles.group}
          role="group"
          aria-label={t("brand.logo")}
          data-field="logo_url"
          tabIndex={-1}
        >
          <h3>
            {t("brand.logo")} <small>{t("optional")}</small>
          </h3>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => file.current?.click()}
              disabled={logo.status === "uploading"}
            >
              {logo.status === "uploading" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <ImagePlus aria-hidden="true" />
              )}
              {logo.status === "uploading"
                ? t("brand.uploading")
                : form.logo_url
                  ? t("brand.replaceLogo")
                  : t("brand.uploadLogo")}
            </button>
            {form.logo_url ? (
              <button
                type="button"
                className={styles.link}
                onClick={() => update({ logo_url: "" })}
              >
                {t("brand.removeLogo")}
              </button>
            ) : null}
          </div>
          <input
            ref={file}
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp,image/avif"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = "";
              if (picked) logo.upload(picked);
            }}
          />
          {logo.status === "failed" || problem("logo_url") ? (
            <Notice tone="error">{t("problems.logo")}</Notice>
          ) : null}
        </div>

        <details className={styles.more}>
          <summary>
            <span>{t("text.title")}</span>
            <span>{t("text.hint")}</span>
          </summary>
          <div
            className={styles.languages}
            role="group"
            aria-label={t("text.language")}
          >
            {locales.map((value) => (
              <button
                key={value}
                type="button"
                lang={value}
                aria-pressed={language === value}
                onClick={() => setLanguage(value)}
              >
                {LOCALE_LABELS[value]}
              </button>
            ))}
          </div>
          <div className={styles.stack}>
            {TEXT_KINDS.map((kind) => {
              const field = `${kind}_${language}` as const;
              return (
                <Field
                  key={field}
                  optional
                  field={field}
                  label={t(`text.${kind}`)}
                  value={form[field]}
                  onChange={(value) => update({ [field]: value })}
                  maxLength={TEXT_LIMITS[kind].max}
                  rows={TEXT_LIMITS[kind].rows}
                  hint={
                    field === "hero_title_en"
                      ? t("text.headlineFallback")
                      : undefined
                  }
                />
              );
            })}
          </div>
          <div className={styles.ai}>
            <h3>{t("ai.title")}</h3>
            <p>{t("ai.explain")}</p>
            <button
              type="button"
              className={styles.secondary}
              onClick={ai.ask}
              disabled={ai.status === "working" || !hasStory}
            >
              {ai.status === "working" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles aria-hidden="true" />
              )}
              {ai.status === "working"
                ? t("ai.working")
                : ai.suggestion
                  ? t("ai.again")
                  : t("ai.ask")}
            </button>
            {ai.status === "failed" ? (
              <Notice tone="error">{t("ai.failed")}</Notice>
            ) : null}
            <Suggestions
              form={form}
              language={language}
              update={update}
              ai={ai}
            />
          </div>
        </details>
      </div>
      <Preview form={form} locale={locale} />
    </div>
  );
}
