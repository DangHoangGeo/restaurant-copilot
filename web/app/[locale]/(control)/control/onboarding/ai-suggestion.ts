import type { AppLocale } from "@/i18n/locales";
import { isValidHexColor } from "@/lib/utils/colors";
import { TEXT_KINDS, type PublicText, type SetupCategory } from "./setup-form";

export interface SuggestedLook {
  id: string;
  name: string;
  brand_color: string;
  accent_color: string;
  logo_url: string | null;
}

/** Drafts from the AI. Nothing here reaches the form until the owner uses it. */
export interface AiSuggestion {
  looks: SuggestedLook[];
  categories: SetupCategory[];
  text: Partial<PublicText>;
}

const word = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

/** Returns null when the generator failed or sent nothing usable. */
export function readSuggestion(data: unknown): AiSuggestion | null {
  if (!data || typeof data !== "object") return null;
  const source = data as Record<string, unknown>;
  // The service answers a failed generation with stock text, marked as such.
  if (source.generated === false) return null;

  const list = (value: unknown) =>
    (Array.isArray(value) ? value : []).filter(
      (item): item is Record<string, unknown> =>
        !!item && typeof item === "object",
    );
  const looks = list(source.brand_options)
    .map((option, index) => ({
      id: word(option.id) || String(index),
      name: word(option.name),
      brand_color: word(option.brand_color),
      accent_color: word(option.accent_color),
      logo_url: word(option.logo_url) || null,
    }))
    .filter((look) => isValidHexColor(look.brand_color));
  const categories = list(source.food_category_suggestions)
    .map((item) => ({
      name_en: word(item.name_en),
      name_ja: word(item.name_ja),
      name_vi: word(item.name_vi),
    }))
    .filter((item) => item.name_en || item.name_ja || item.name_vi);
  const text: Partial<PublicText> = {};
  for (const kind of TEXT_KINDS) {
    for (const language of [
      "en",
      "ja",
      "vi",
    ] as const satisfies readonly AppLocale[]) {
      const value = word(source[`${kind}_${language}`]);
      if (value) text[`${kind}_${language}`] = value;
    }
  }
  return looks.length || categories.length || Object.keys(text).length
    ? { looks, categories, text }
    : null;
}
