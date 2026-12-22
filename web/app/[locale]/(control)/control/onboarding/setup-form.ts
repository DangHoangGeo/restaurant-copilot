import type { ZodIssue } from "zod";
import { organizationOnboardingSchema } from "@/lib/server/organizations/schemas";
import {
  createDefaultOpeningHours,
  normalizeOpeningHours,
  type OpeningHours,
} from "@/lib/utils/opening-hours";
import type { AppLocale } from "@/i18n/locales";

export const SETUP_STEPS = ["company", "brand", "branch", "review"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export const TEXT_KINDS = [
  "hero_title",
  "description",
  "hero_subtitle",
  "owner_story",
] as const;
export type TextKind = (typeof TEXT_KINDS)[number];
export type PublicText = Record<`${TextKind}_${AppLocale}`, string>;

export interface SetupCategory {
  name_en: string;
  name_ja: string;
  name_vi: string;
}

export interface SetupForm extends PublicText {
  name: string;
  country: string;
  timezone: string;
  currency: string;
  logo_url: string;
  brand_color: string;
  address: string;
  phone: string;
  email: string;
  branch_name: string;
  branch_code: string;
  default_language: AppLocale;
  /** Percent, as typed. */
  tax: string;
  branch_address: string;
  branch_phone: string;
  branch_email: string;
  opening_hours: OpeningHours;
  categories: SetupCategory[];
}

/** Only what the owner changed. Saved on the device and laid over the server's values. */
export type SetupEdits = Partial<SetupForm>;

export type StarterBranch = { id: string } & Partial<
  Record<
    | "name"
    | "branch_code"
    | "subdomain"
    | "default_language"
    | "address"
    | "phone"
    | "email"
    | "logo_url"
    | `${Exclude<TextKind, "description">}_${AppLocale}`,
    string | null
  >
> & { tax?: number | null; opening_hours?: unknown };

export type SetupCompany = Pick<
  SetupForm,
  | "name"
  | "country"
  | "timezone"
  | "currency"
  | "brand_color"
  | "address"
  | "phone"
  | "email"
  | `description_${AppLocale}`
> & { logo_url: string | null };

/** Categories most of the first restaurants share, checked in all three languages. */
export const STARTER_CATEGORIES: readonly SetupCategory[] = [
  { name_vi: "Món nước", name_ja: "麺・スープ", name_en: "Noodle soups" },
  { name_vi: "Món cơm", name_ja: "ご飯もの", name_en: "Rice dishes" },
  { name_vi: "Khai vị", name_ja: "前菜", name_en: "Starters" },
  { name_vi: "Món chính", name_ja: "メイン", name_en: "Mains" },
  { name_vi: "Bánh mì", name_ja: "バインミー", name_en: "Bánh mì" },
  { name_vi: "Đồ uống", name_ja: "ドリンク", name_en: "Drinks" },
  { name_vi: "Tráng miệng", name_ja: "デザート", name_en: "Desserts" },
];

const TEXT_KEYS = TEXT_KINDS.flatMap((kind) =>
  (["en", "ja", "vi"] as const).map(
    (language) => `${kind}_${language}` as const,
  ),
);

/** What the owner sees: their edits, then the server's values, then company contact for the branch. */
export function resolveForm(
  company: SetupCompany,
  branch: StarterBranch | null,
  edits: SetupEdits,
): SetupForm {
  const shared = {
    address: edits.address ?? company.address,
    phone: edits.phone ?? company.phone,
    email: edits.email ?? company.email,
  };
  const text = Object.fromEntries(
    TEXT_KEYS.map((key) => [
      key,
      (branch as Record<string, unknown> | null)?.[key] ||
        (company as Record<string, unknown>)[key] ||
        "",
    ]),
  ) as PublicText;
  return {
    ...text,
    ...company,
    logo_url: company.logo_url || branch?.logo_url || "",
    branch_name: branch?.name ?? "",
    branch_code: branch?.branch_code || branch?.subdomain || "",
    default_language:
      (branch?.default_language as AppLocale | null | undefined) ?? "ja",
    tax:
      branch?.tax != null ? String(Math.round(branch.tax * 1000) / 10) : "10",
    branch_address: branch?.address || shared.address,
    branch_phone: branch?.phone || shared.phone,
    branch_email: branch?.email || shared.email,
    opening_hours: branch
      ? normalizeOpeningHours(branch.opening_hours)
      : createDefaultOpeningHours(),
    categories: [],
    ...edits,
  };
}

export function cleanBranchCode(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);
}

/** Compares names the way the owner reads them, in any script. */
const nameKey = (name: string) =>
  name.trim().normalize("NFC").toLocaleLowerCase();

export function sameCategory(a: SetupCategory, b: SetupCategory): boolean {
  const names = new Set(
    [a.name_en, a.name_ja, a.name_vi].map(nameKey).filter(Boolean),
  );
  return [b.name_en, b.name_ja, b.name_vi]
    .map(nameKey)
    .some((name) => name !== "" && names.has(name));
}

/** A category typed in one language. The others stay empty until someone translates them. */
export function typedCategory(
  name: string,
  language: AppLocale,
): SetupCategory {
  return {
    name_en: "",
    name_ja: "",
    name_vi: "",
    [`name_${language}`]: name.trim(),
  };
}

export function categoryName(
  category: SetupCategory,
  language: AppLocale,
): string {
  return (
    category[`name_${language}`] ||
    category.name_vi ||
    category.name_ja ||
    category.name_en
  );
}

/** The public headline in English is required; without one, guests see the branch name. */
export function englishHeadline(form: SetupForm): {
  text: string;
  fromBranchName: boolean;
} {
  const written = form.hero_title_en.trim();
  return written
    ? { text: written, fromBranchName: false }
    : { text: form.branch_name.trim(), fromBranchName: true };
}

const orNull = (value: string): string | null => value.trim() || null;

export function buildSetupPayload(form: SetupForm, branchId: string) {
  const text = (key: keyof PublicText) => orNull(form[key]);
  return {
    name: form.name.trim(),
    country: form.country,
    timezone: form.timezone,
    currency: form.currency,
    logo_url: orNull(form.logo_url),
    brand_color: form.brand_color,
    address: orNull(form.address),
    phone: orNull(form.phone),
    email: orNull(form.email),
    description_en: text("description_en"),
    description_ja: text("description_ja"),
    description_vi: text("description_vi"),
    shared_menu_categories: form.categories.map((category) => ({
      // English is the required fallback name, so an untranslated category
      // shows the name the owner typed instead of an empty one.
      name_en: category.name_en || categoryName(category, "vi"),
      name_ja: category.name_ja || null,
      name_vi: category.name_vi || null,
    })),
    primary_branch: {
      id: branchId,
      name: form.branch_name.trim(),
      branch_code: cleanBranchCode(form.branch_code),
      default_language: form.default_language,
      tax:
        form.tax.trim() === ""
          ? Number.NaN
          : Math.round(Number(form.tax) * 10) / 1000,
      address: orNull(form.branch_address),
      opening_hours: form.opening_hours,
      phone: orNull(form.branch_phone),
      email: orNull(form.branch_email),
      logo_url: orNull(form.logo_url),
      hero_title_en: englishHeadline(form).text,
      hero_title_ja: text("hero_title_ja"),
      hero_title_vi: text("hero_title_vi"),
      hero_subtitle_en: text("hero_subtitle_en"),
      hero_subtitle_ja: text("hero_subtitle_ja"),
      hero_subtitle_vi: text("hero_subtitle_vi"),
      owner_story_en: text("owner_story_en"),
      owner_story_ja: text("owner_story_ja"),
      owner_story_vi: text("owner_story_vi"),
    },
  };
}

export type SetupProblem = {
  field: keyof SetupForm;
  step: SetupStep;
  key: string;
};

const FIELD_KEYS: Partial<
  Record<keyof SetupForm, { step: SetupStep; key: string }>
> = {
  name: { step: "company", key: "name" },
  address: { step: "company", key: "address" },
  phone: { step: "company", key: "phone" },
  email: { step: "company", key: "email" },
  brand_color: { step: "brand", key: "color" },
  logo_url: { step: "brand", key: "logo" },
  categories: { step: "brand", key: "category" },
  branch_name: { step: "branch", key: "branchName" },
  branch_code: { step: "branch", key: "branchCode" },
  tax: { step: "branch", key: "tax" },
  branch_address: { step: "branch", key: "branchAddress" },
  branch_phone: { step: "branch", key: "phone" },
  branch_email: { step: "branch", key: "email" },
  opening_hours: { step: "branch", key: "hours" },
};

/** Every problem the screen may have to explain, for the translation check. */
export const PROBLEM_KEYS: readonly string[] = [
  ...new Set([...Object.values(FIELD_KEYS).map(({ key }) => key), "text"]),
];

function issueField(issue: ZodIssue): keyof SetupForm {
  const [area, inner] = issue.path;
  if (area === "shared_menu_categories") return "categories";
  if (area !== "primary_branch") return area as keyof SetupForm;
  if (
    ["name", "address", "phone", "email"].includes(String(inner)) ||
    inner === "branch_code"
  ) {
    return (
      inner === "branch_code" ? inner : `branch_${inner}`
    ) as keyof SetupForm;
  }
  return inner as keyof SetupForm;
}

/** Checks the same rules the server applies, plus the branch address guests need. */
export function setupProblems(form: SetupForm): SetupProblem[] {
  const placeholder = "00000000-0000-4000-8000-000000000000";
  const result = organizationOnboardingSchema.safeParse(
    buildSetupPayload(form, placeholder),
  );
  const fields = new Set<keyof SetupForm>(
    result.success ? [] : result.error.issues.map(issueField),
  );
  if (!form.branch_address.trim()) fields.add("branch_address");
  // The fallback headline is the branch name; ask for the name, not the headline.
  if (!form.branch_name.trim()) fields.delete("hero_title_en");
  return [...fields].map((field) => ({
    field,
    ...(FIELD_KEYS[field] ?? { step: "brand" as const, key: "text" }),
  }));
}
