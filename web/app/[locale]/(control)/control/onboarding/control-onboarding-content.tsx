"use client";

import {
  type CSSProperties,
  type ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Building2,
  Check,
  ChevronRight,
  AlertCircle,
  ImagePlus,
  Loader2,
  Mail,
  MapPin,
  Palette,
  Phone,
  RefreshCw,
  Sparkles,
  Store,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { toast } from "sonner";
import { OperatingHoursEditor } from "@/components/features/admin/dashboard/OperatingHoursEditor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  createDefaultOpeningHours,
  normalizeOpeningHours,
  OPENING_HOURS_DAYS,
  summarizeOpeningHours,
  type OpeningHours,
} from "@/lib/utils/opening-hours";
import { createCustomerThemeProperties } from "@/lib/utils/colors";
import type { Restaurant } from "@/shared/types/restaurant";

const TIMEZONES = [
  { value: "Asia/Tokyo", key: "tokyo" },
  { value: "Asia/Ho_Chi_Minh", key: "hoChiMinh" },
  { value: "Asia/Singapore", key: "singapore" },
] as const;

const CURRENCIES = [
  { value: "JPY", label: "JPY" },
  { value: "VND", label: "VND" },
  { value: "USD", label: "USD" },
];

const COUNTRIES = ["JP", "VN", "SG"] as const;

const LANGUAGES = [
  { value: "ja", label: "日本語" },
  { value: "en", label: "English" },
  { value: "vi", label: "Tiếng Việt" },
] as const;

const STEPS = [
  { id: "company", icon: Building2 },
  { id: "brand", icon: Sparkles },
  { id: "branch", icon: Store },
  { id: "review", icon: Check },
] as const;

const BRAND_COLOR_HEX_RE = /^#([0-9A-Fa-f]{6})$/;

type StepId = (typeof STEPS)[number]["id"];

type CompanyDraft = {
  name: string;
  publicSubdomain: string;
  timezone: string;
  currency: string;
  country: string;
  logo_url: string;
  brand_color: string;
  description_en: string;
  description_ja: string;
  description_vi: string;
  address: string;
  phone: string;
  email: string;
  serviceFocus: string;
};

type BranchSetupDraft = {
  ownerLanguage: "en" | "ja" | "vi";
  branchName: string;
  branchCode: string;
  branchAddress: string;
  branchPhone: string;
  branchEmail: string;
};

type BranchDraft = {
  id: string;
  name: string;
  branch_code: string;
  default_language: "en" | "ja" | "vi";
  tax: string;
  opening_hours: OpeningHours;
  logo_url: string;
  hero_title_en: string;
  hero_title_ja: string;
  hero_title_vi: string;
  hero_subtitle_en: string;
  hero_subtitle_ja: string;
  hero_subtitle_vi: string;
  owner_story_en: string;
  owner_story_ja: string;
  owner_story_vi: string;
};

type BrandOption = {
  id: string;
  name: string;
  summary: string;
  brand_color: string;
  accent_color: string;
  color_reason?: string;
  logo_url: string | null;
};

type MenuCategorySuggestion = {
  key: string;
  name_en: string;
  name_ja: string;
  name_vi: string;
  kind: "basic" | "specialty";
};

type StoredOnboardingDraft = {
  company?: Partial<CompanyDraft>;
  branchSetup?: Partial<BranchSetupDraft>;
  branch?: Partial<BranchDraft>;
  brandOptions?: BrandOption[];
  selectedBrandOptionId?: string | null;
  categorySuggestions?: MenuCategorySuggestion[];
  selectedCategoryKeys?: string[];
};

interface ControlOnboardingInitial {
  name: string;
  publicSubdomain: string;
  timezone: string;
  currency: string;
  country: string;
  logo_url: string | null;
  brand_color: string;
  description_en: string;
  description_ja: string;
  description_vi: string;
  address: string;
  phone: string;
  email: string;
}

interface ControlOnboardingContentProps {
  locale: string;
  initial: ControlOnboardingInitial;
  canEdit: boolean;
}

function getCategoryKey(category: {
  name_en?: string | null;
  name_ja?: string | null;
  name_vi?: string | null;
}) {
  const source =
    category.name_en?.trim() ||
    category.name_ja?.trim() ||
    category.name_vi?.trim() ||
    "";

  return source
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function getLocalizedValue(
  locale: "en" | "ja" | "vi",
  values: { en?: string; ja?: string; vi?: string },
) {
  return values[locale] || values.en || values.ja || values.vi || "";
}

function getLocalizedCategoryName(
  locale: "en" | "ja" | "vi",
  category: MenuCategorySuggestion,
) {
  if (locale === "ja") return category.name_ja || category.name_en;
  if (locale === "vi") return category.name_vi || category.name_en;
  return category.name_en;
}

function sanitizeBranchCode(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);
}

function StepButton({
  label,
  hint,
  index,
  isActive,
  isDone,
  icon: Icon,
  onClick,
}: {
  label: string;
  hint: string;
  index: number;
  isActive: boolean;
  isDone: boolean;
  icon: typeof Building2;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        "rounded-[22px] px-4 py-3 text-left transition ring-1 ring-inset",
        isActive
          ? "bg-[var(--control-copper)] text-[var(--control-ink)] ring-[var(--control-line)]"
          : isDone
            ? "bg-[var(--control-surface)] text-foreground ring-border/60 hover:bg-[var(--control-surface-strong)]"
            : "bg-[var(--control-surface-soft)] text-muted-foreground ring-border/40",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] opacity-70">
            0{index + 1}
          </p>
          <p className="mt-2 text-sm font-semibold">{label}</p>
          <p className="mt-1 text-xs opacity-70">{hint}</p>
        </div>
        <span
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-2xl",
            isActive ? "bg-background/10" : "bg-muted",
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
      </div>
    </button>
  );
}

export function ControlOnboardingContent({
  locale,
  initial,
  canEdit,
}: ControlOnboardingContentProps) {
  const router = useRouter();
  const t = useTranslations("owner.setup");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previousCompanyContactRef = useRef({
    address: initial.address,
    phone: initial.phone,
    email: initial.email,
  });

  const [step, setStep] = useState<StepId>("company");
  const [loadingBranch, setLoadingBranch] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [showRegenerateConfirm, setShowRegenerateConfirm] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [branchLoadError, setBranchLoadError] = useState<string | null>(null);

  const [company, setCompany] = useState<CompanyDraft>({
    name: initial.name,
    publicSubdomain: initial.publicSubdomain,
    timezone: initial.timezone,
    currency: initial.currency,
    country: initial.country,
    logo_url: initial.logo_url ?? "",
    brand_color: initial.brand_color,
    description_en: initial.description_en,
    description_ja: initial.description_ja,
    description_vi: initial.description_vi,
    address: initial.address,
    phone: initial.phone,
    email: initial.email,
    serviceFocus:
      initial.description_vi ||
      initial.description_ja ||
      initial.description_en ||
      "",
  });

  const [branchSetup, setBranchSetup] = useState<BranchSetupDraft>({
    ownerLanguage: (locale as "en" | "ja" | "vi") || "vi",
    branchName: "",
    branchCode: "",
    branchAddress: initial.address,
    branchPhone: initial.phone,
    branchEmail: initial.email,
  });

  const [branch, setBranch] = useState<BranchDraft>({
    id: "",
    name: "",
    branch_code: "",
    default_language: "ja",
    tax: "10",
    opening_hours: createDefaultOpeningHours(),
    logo_url: initial.logo_url ?? "",
    hero_title_en: "",
    hero_title_ja: "",
    hero_title_vi: "",
    hero_subtitle_en: "",
    hero_subtitle_ja: "",
    hero_subtitle_vi: "",
    owner_story_en: "",
    owner_story_ja: "",
    owner_story_vi: "",
  });

  const [brandOptions, setBrandOptions] = useState<BrandOption[]>([]);
  const [selectedBrandOptionId, setSelectedBrandOptionId] = useState<
    string | null
  >(null);
  const [categorySuggestions, setCategorySuggestions] = useState<
    MenuCategorySuggestion[]
  >([]);
  const [selectedCategoryKeys, setSelectedCategoryKeys] = useState<string[]>(
    [],
  );

  const disabled = !canEdit || saving || uploadingLogo;
  const draftKey = `control_onboarding_draft_${initial.publicSubdomain}`;

  const reportSetupError = useCallback((message: string) => {
    setSetupError(message);
    toast.error(message);
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;

      const draft = JSON.parse(raw) as StoredOnboardingDraft;
      if (draft.company) {
        setCompany((current) => ({
          ...current,
          ...draft.company,
          publicSubdomain: current.publicSubdomain,
        }));
      }
      if (draft.branchSetup) {
        setBranchSetup((current) => ({ ...current, ...draft.branchSetup }));
      }
      if (draft.branch) {
        setBranch((current) => ({ ...current, ...draft.branch }));
      }
      if (draft.brandOptions) {
        setBrandOptions(draft.brandOptions);
      }
      if (draft.selectedBrandOptionId !== undefined) {
        setSelectedBrandOptionId(draft.selectedBrandOptionId);
      }
      if (draft.categorySuggestions) {
        setCategorySuggestions(draft.categorySuggestions);
      }
      if (draft.selectedCategoryKeys) {
        setSelectedCategoryKeys(draft.selectedCategoryKeys);
      }
    } catch {
      // Ignore stale or corrupt local draft payloads.
    }
  }, [draftKey]);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          draftKey,
          JSON.stringify({
            company: {
              name: company.name,
              timezone: company.timezone,
              currency: company.currency,
              country: company.country,
              logo_url: company.logo_url,
              brand_color: company.brand_color,
              description_en: company.description_en,
              description_ja: company.description_ja,
              description_vi: company.description_vi,
              address: company.address,
              phone: company.phone,
              email: company.email,
              serviceFocus: company.serviceFocus,
            },
            branchSetup,
            branch,
            brandOptions,
            selectedBrandOptionId,
            categorySuggestions,
            selectedCategoryKeys,
          } satisfies StoredOnboardingDraft),
        );
      } catch {
        // localStorage can be unavailable in some browser modes.
      }
    }, 700);

    return () => clearTimeout(timer);
  }, [
    branch,
    brandOptions,
    branchSetup,
    categorySuggestions,
    company,
    draftKey,
    selectedBrandOptionId,
    selectedCategoryKeys,
  ]);

  useEffect(() => {
    const previous = previousCompanyContactRef.current;

    setBranchSetup((current) => ({
      ...current,
      branchAddress:
        !current.branchAddress || current.branchAddress === previous.address
          ? company.address
          : current.branchAddress,
      branchPhone:
        !current.branchPhone || current.branchPhone === previous.phone
          ? company.phone
          : current.branchPhone,
      branchEmail:
        !current.branchEmail || current.branchEmail === previous.email
          ? company.email
          : current.branchEmail,
    }));

    previousCompanyContactRef.current = {
      address: company.address,
      phone: company.phone,
      email: company.email,
    };
  }, [company.address, company.email, company.phone]);

  const loadStarterBranch = useCallback(async () => {
    setLoadingBranch(true);
    setBranchLoadError(null);
    setSetupError(null);

    try {
      const response = await fetch(
        "/api/v1/owner/organization/onboarding/starter-branch",
        {
          credentials: "include",
        },
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(t("messages.loadBranchFailed"));
      }

      const restaurant = data.restaurant as Restaurant | null | undefined;
      if (!restaurant) {
        throw new Error(t("messages.noStarterBranch"));
      }

      setBranch((current) => ({
        ...current,
        id: restaurant.id,
        name: restaurant.name ?? "",
        branch_code: restaurant.branch_code ?? restaurant.subdomain ?? "",
        default_language: (restaurant.default_language ??
          current.default_language) as "en" | "ja" | "vi",
        tax:
          restaurant.tax != null
            ? String(Math.round(restaurant.tax * 100))
            : current.tax,
        opening_hours: normalizeOpeningHours(restaurant.opening_hours),
        logo_url: restaurant.logo_url ?? current.logo_url,
        hero_title_en: restaurant.hero_title_en ?? "",
        hero_title_ja: restaurant.hero_title_ja ?? "",
        hero_title_vi: restaurant.hero_title_vi ?? "",
        hero_subtitle_en: restaurant.hero_subtitle_en ?? "",
        hero_subtitle_ja: restaurant.hero_subtitle_ja ?? "",
        hero_subtitle_vi: restaurant.hero_subtitle_vi ?? "",
        owner_story_en: restaurant.owner_story_en ?? "",
        owner_story_ja: restaurant.owner_story_ja ?? "",
        owner_story_vi: restaurant.owner_story_vi ?? "",
      }));

      setBranchSetup((current) => ({
        ...current,
        branchName: restaurant.name ?? current.branchName,
        branchCode:
          restaurant.branch_code ?? restaurant.subdomain ?? current.branchCode,
        branchAddress: restaurant.address ?? current.branchAddress,
        branchPhone: restaurant.phone ?? current.branchPhone,
        branchEmail: restaurant.email ?? current.branchEmail,
      }));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t("messages.loadBranchFailed");
      setBranchLoadError(message);
      reportSetupError(message);
    } finally {
      setLoadingBranch(false);
    }
  }, [reportSetupError, t]);

  useEffect(() => {
    void loadStarterBranch();
  }, [loadStarterBranch]);

  // Shown to the owner in their language; the English summary is only sent
  // to the AI generator as context.
  const formatOpeningHours = (hours: OpeningHours) =>
    OPENING_HOURS_DAYS.map((day) => {
      const value = hours[day];
      const label = t(`hours.days.${day}`);
      if (!value || value.isClosed || !value.isOpen) {
        return t("hours.closed", { day: label });
      }
      return t("hours.open", {
        day: label,
        open: value.openTime,
        close: value.closeTime,
      });
    }).join(", ");

  const currentStepIndex = STEPS.findIndex((item) => item.id === step);
  const previewLanguage = branchSetup.ownerLanguage;

  const selectedBrandOption = useMemo(
    () =>
      brandOptions.find((option) => option.id === selectedBrandOptionId) ??
      null,
    [brandOptions, selectedBrandOptionId],
  );

  const selectedCategories = useMemo(
    () =>
      categorySuggestions.filter((category) =>
        selectedCategoryKeys.includes(category.key),
      ),
    [categorySuggestions, selectedCategoryKeys],
  );

  const previewCompanyDescription = getLocalizedValue(previewLanguage, {
    en: company.description_en,
    ja: company.description_ja,
    vi: company.description_vi,
  });

  const previewHeroTitle = getLocalizedValue(previewLanguage, {
    en: branch.hero_title_en,
    ja: branch.hero_title_ja,
    vi: branch.hero_title_vi,
  });

  const previewHeroSubtitle = getLocalizedValue(previewLanguage, {
    en: branch.hero_subtitle_en,
    ja: branch.hero_subtitle_ja,
    vi: branch.hero_subtitle_vi,
  });

  const previewOwnerStory = getLocalizedValue(previewLanguage, {
    en: branch.owner_story_en,
    ja: branch.owner_story_ja,
    vi: branch.owner_story_vi,
  });

  const applyAiDraft = async () => {
    if (!company.name.trim()) {
      reportSetupError(t("messages.needCompanyName"));
      return false;
    }

    if (!company.serviceFocus.trim()) {
      reportSetupError(t("messages.needStory"));
      return false;
    }

    setGenerating(true);

    try {
      const response = await fetch(
        "/api/v1/owner/organization/onboarding/ai-generate",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyName: company.name,
            branchName: branchSetup.branchName || undefined,
            ownerLanguage: branchSetup.ownerLanguage,
            ownerIntro: company.serviceFocus,
            openingHours: summarizeOpeningHours(branch.opening_hours),
            city: company.address || branchSetup.branchAddress || undefined,
            specialties: company.serviceFocus,
          }),
        },
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        reportSetupError(t("messages.generateFailed"));
        return false;
      }

      const nextBrandOptions = Array.isArray(data.brand_options)
        ? (data.brand_options as BrandOption[])
        : [];
      const nextCategorySuggestions = Array.isArray(
        data.food_category_suggestions,
      )
        ? (
            data.food_category_suggestions as Array<{
              name_en?: string;
              name_ja?: string;
              name_vi?: string;
              kind?: string;
            }>
          )
            .map((category) => ({
              key:
                getCategoryKey(category) ||
                `category-${Math.random().toString(36).slice(2, 8)}`,
              name_en: category.name_en?.trim() || "",
              name_ja:
                category.name_ja?.trim() || category.name_en?.trim() || "",
              name_vi:
                category.name_vi?.trim() || category.name_en?.trim() || "",
              kind:
                category.kind === "specialty"
                  ? "specialty"
                  : ("basic" as "basic" | "specialty"),
            }))
            .filter((category) => category.name_en.length > 0)
        : [];

      const uniqueCategories: MenuCategorySuggestion[] = [];
      const seenCategoryKeys = new Set<string>();
      nextCategorySuggestions.forEach((category) => {
        if (!seenCategoryKeys.has(category.key)) {
          seenCategoryKeys.add(category.key);
          uniqueCategories.push(category);
        }
      });

      const defaultBrandOption = nextBrandOptions[0] ?? null;

      setBrandOptions(nextBrandOptions);
      setSelectedBrandOptionId(defaultBrandOption?.id ?? null);
      setCategorySuggestions(uniqueCategories);
      setSelectedCategoryKeys(uniqueCategories.map((category) => category.key));

      setCompany((current) => ({
        ...current,
        logo_url: defaultBrandOption?.logo_url ?? current.logo_url,
        brand_color:
          defaultBrandOption?.brand_color ??
          data.brand_color ??
          current.brand_color,
        description_en: data.description_en ?? current.description_en,
        description_ja: data.description_ja ?? current.description_ja,
        description_vi: data.description_vi ?? current.description_vi,
      }));

      setBranch((current) => ({
        ...current,
        name: branchSetup.branchName || current.name,
        branch_code: branchSetup.branchCode || current.branch_code,
        logo_url: defaultBrandOption?.logo_url ?? current.logo_url,
        hero_title_en: data.hero_title_en ?? current.hero_title_en,
        hero_title_ja: data.hero_title_ja ?? current.hero_title_ja,
        hero_title_vi: data.hero_title_vi ?? current.hero_title_vi,
        hero_subtitle_en: data.hero_subtitle_en ?? current.hero_subtitle_en,
        hero_subtitle_ja: data.hero_subtitle_ja ?? current.hero_subtitle_ja,
        hero_subtitle_vi: data.hero_subtitle_vi ?? current.hero_subtitle_vi,
        owner_story_en: data.owner_story_en ?? current.owner_story_en,
        owner_story_ja: data.owner_story_ja ?? current.owner_story_ja,
        owner_story_vi: data.owner_story_vi ?? current.owner_story_vi,
      }));

      setShowRegenerateConfirm(false);
      setSetupError(null);
      setStep("brand");
      toast.success(t("messages.suggestionsReady"));
      return true;
    } catch {
      reportSetupError(t("messages.generateFailed"));
      return false;
    } finally {
      setGenerating(false);
    }
  };

  const handleSelectBrandOption = (option: BrandOption) => {
    setSelectedBrandOptionId(option.id);
    setCompany((current) => ({
      ...current,
      brand_color: option.brand_color,
      logo_url: option.logo_url ?? current.logo_url,
    }));
    setBranch((current) => ({
      ...current,
      logo_url: option.logo_url ?? current.logo_url,
    }));
  };

  const handleLogoSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    setUploadingLogo(true);

    try {
      const body = new FormData();
      body.set("file", file);

      const response = await fetch("/api/v1/owner/organization/logo", {
        method: "POST",
        body,
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(t("messages.logoFailed"));
        return;
      }

      setCompany((current) => ({
        ...current,
        logo_url: data.url ?? current.logo_url,
      }));
      setBranch((current) => ({
        ...current,
        logo_url: data.url ?? current.logo_url,
      }));
      toast.success(t("messages.logoUploaded"));
    } catch {
      toast.error(t("messages.logoFailed"));
    } finally {
      setUploadingLogo(false);
    }
  };

  const validateBrandStep = () => {
    if (brandOptions.length === 0) {
      reportSetupError(t("messages.needSuggestions"));
      return false;
    }

    if (selectedCategories.length === 0) {
      reportSetupError(t("messages.needCategory"));
      return false;
    }

    if (!BRAND_COLOR_HEX_RE.test(company.brand_color)) {
      reportSetupError(t("messages.invalidColor"));
      return false;
    }

    setSetupError(null);
    return true;
  };

  const validateBranchStep = () => {
    if (loadingBranch) {
      reportSetupError(t("messages.branchLoading"));
      return false;
    }

    if (branchLoadError) {
      reportSetupError(branchLoadError);
      return false;
    }

    if (!branch.id) {
      reportSetupError(t("messages.branchNotLoaded"));
      return false;
    }

    if (!branchSetup.branchName.trim()) {
      reportSetupError(t("messages.needBranchName"));
      return false;
    }

    if (!sanitizeBranchCode(branchSetup.branchCode)) {
      reportSetupError(t("messages.needBranchCode"));
      return false;
    }

    if (!branchSetup.branchAddress.trim()) {
      reportSetupError(t("messages.needBranchAddress"));
      return false;
    }

    setSetupError(null);
    return true;
  };

  const handleSave = async () => {
    if (!validateBrandStep() || !validateBranchStep()) {
      return;
    }

    if (!branch.hero_title_en.trim()) {
      reportSetupError(t("messages.needHomepageCopy"));
      return;
    }

    setSaving(true);

    try {
      const response = await fetch("/api/v1/owner/organization/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: company.name,
          country: company.country,
          timezone: company.timezone,
          currency: company.currency,
          logo_url: company.logo_url || null,
          brand_color: company.brand_color,
          address: company.address || null,
          phone: company.phone || null,
          email: company.email || null,
          description_en: company.description_en || null,
          description_ja: company.description_ja || null,
          description_vi: company.description_vi || null,
          shared_menu_categories: selectedCategories.map((category) => ({
            name_en: category.name_en,
            name_ja: category.name_ja || null,
            name_vi: category.name_vi || null,
          })),
          primary_branch: {
            id: branch.id,
            name: branchSetup.branchName.trim(),
            branch_code: sanitizeBranchCode(branchSetup.branchCode),
            default_language: branch.default_language,
            tax: Number(branch.tax) / 100,
            address: branchSetup.branchAddress || null,
            opening_hours: branch.opening_hours,
            phone: branchSetup.branchPhone || null,
            email: branchSetup.branchEmail || null,
            logo_url: company.logo_url || branch.logo_url || null,
            hero_title_en: branch.hero_title_en || null,
            hero_title_ja: branch.hero_title_ja || null,
            hero_title_vi: branch.hero_title_vi || null,
            hero_subtitle_en: branch.hero_subtitle_en || null,
            hero_subtitle_ja: branch.hero_subtitle_ja || null,
            hero_subtitle_vi: branch.hero_subtitle_vi || null,
            owner_story_en: branch.owner_story_en || null,
            owner_story_ja: branch.owner_story_ja || null,
            owner_story_vi: branch.owner_story_vi || null,
          },
        }),
      });

      if (!response.ok) {
        reportSetupError(t("messages.saveFailed"));
        return;
      }

      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore draft cleanup issues.
      }

      toast.success(t("messages.completed"));
      router.push(`/${locale}/control/overview`);
      router.refresh();
    } catch {
      reportSetupError(t("messages.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const handleNext = async () => {
    if (!canEdit) {
      reportSetupError(t("messages.noPermission"));
      return;
    }

    if (uploadingLogo) {
      reportSetupError(t("messages.logoUploading"));
      return;
    }

    if (step === "company") {
      await applyAiDraft();
      return;
    }

    if (step === "brand") {
      if (!validateBrandStep()) return;
      setStep("branch");
      return;
    }

    if (step === "branch") {
      if (!validateBranchStep()) return;
      setStep("review");
      return;
    }

    await handleSave();
  };

  const handleBack = () => {
    if (step === "brand") {
      setStep("company");
      return;
    }

    if (step === "branch") {
      setStep("brand");
      return;
    }

    if (step === "review") {
      setStep("branch");
    }
  };

  const nextButtonLabel =
    step === "company"
      ? t("actions.generate")
      : step === "brand"
        ? t("actions.toBranch")
        : step === "branch"
          ? t("actions.review")
          : t("actions.finish");

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <section className="relative overflow-hidden rounded-[32px] bg-card p-6 ring-1 ring-border/50 sm:p-8">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_top_right,rgba(234,88,12,0.18),transparent_52%)]"
        />

        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-2xl space-y-3">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {t("heroTitle")}
            </h2>
          </div>

          <div className="rounded-[24px] bg-[var(--control-surface)] px-4 py-3 text-right ring-1 ring-border/50 backdrop-blur">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              {t("companyHost")}
            </p>
            <p className="mt-1 break-all text-sm font-semibold">
              {company.publicSubdomain}.coorder.ai
            </p>
          </div>
        </div>

        <div className="relative mt-6 grid gap-2 sm:grid-cols-4">
          {STEPS.map((item, index) => (
            <StepButton
              key={item.id}
              label={t(`steps.${item.id}.label`)}
              hint={t(`steps.${item.id}.hint`)}
              index={index}
              icon={item.icon}
              isActive={item.id === step}
              isDone={index < currentStepIndex}
              onClick={
                index < currentStepIndex ? () => setStep(item.id) : undefined
              }
            />
          ))}
        </div>
      </section>

      {setupError ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-[24px] border border-destructive/25 bg-destructive/8 p-4 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="leading-6">{setupError}</p>
          </div>
          {branchLoadError ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-2xl border-destructive/25 text-destructive hover:text-destructive"
              onClick={() => {
                void loadStarterBranch();
              }}
              disabled={loadingBranch}
            >
              {loadingBranch ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              {t("retry")}
            </Button>
          ) : null}
        </div>
      ) : null}

      <section className="rounded-[32px] bg-card p-5 ring-1 ring-border/50 sm:p-8">
        {step === "company" ? (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-sm font-medium text-muted-foreground">
                  {t("stepNumber", { number: 1 })}
                </p>
                <h3 className="text-2xl font-semibold tracking-tight">
                  {t("company.title")}
                </h3>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="company-name">{t("company.name")}</Label>
                  <Input
                    id="company-name"
                    value={company.name}
                    onChange={(event) =>
                      setCompany((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                    disabled={disabled}
                    className="h-12 rounded-2xl"
                    placeholder={t("company.namePlaceholder")}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>{t("company.country")}</Label>
                  <Select
                    value={company.country}
                    onValueChange={(value) =>
                      setCompany((current) => ({ ...current, country: value }))
                    }
                    disabled={disabled}
                  >
                    <SelectTrigger className="h-12 rounded-2xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COUNTRIES.map((country) => (
                        <SelectItem key={country} value={country}>
                          {t(`countries.${country}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>{t("company.timezone")}</Label>
                  <Select
                    value={company.timezone}
                    onValueChange={(value) =>
                      setCompany((current) => ({ ...current, timezone: value }))
                    }
                    disabled={disabled}
                  >
                    <SelectTrigger className="h-12 rounded-2xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TIMEZONES.map((timezone) => (
                        <SelectItem key={timezone.value} value={timezone.value}>
                          {t(`timezones.${timezone.key}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label>{t("company.currency")}</Label>
                  <Select
                    value={company.currency}
                    onValueChange={(value) =>
                      setCompany((current) => ({ ...current, currency: value }))
                    }
                    disabled={disabled}
                  >
                    <SelectTrigger className="h-12 rounded-2xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CURRENCIES.map((currency) => (
                        <SelectItem key={currency.value} value={currency.value}>
                          {currency.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="company-address">{t("company.address")}</Label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-4 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="company-address"
                      value={company.address}
                      onChange={(event) =>
                        setCompany((current) => ({
                          ...current,
                          address: event.target.value,
                        }))
                      }
                      disabled={disabled}
                      className="h-12 rounded-2xl pl-10"
                      placeholder={t("company.addressPlaceholder")}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="company-phone">{t("company.phone")}</Label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-4 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="company-phone"
                      value={company.phone}
                      onChange={(event) =>
                        setCompany((current) => ({
                          ...current,
                          phone: event.target.value,
                        }))
                      }
                      disabled={disabled}
                      className="h-12 rounded-2xl pl-10"
                      placeholder="+81-3-0000-0000"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="company-email">{t("company.email")}</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-4 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="company-email"
                      type="email"
                      value={company.email}
                      onChange={(event) =>
                        setCompany((current) => ({
                          ...current,
                          email: event.target.value,
                        }))
                      }
                      disabled={disabled}
                      className="h-12 rounded-2xl pl-10"
                      placeholder={t("company.emailPlaceholder")}
                    />
                  </div>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="company-story">{t("company.story")}</Label>
                  <Textarea
                    id="company-story"
                    value={company.serviceFocus}
                    onChange={(event) =>
                      setCompany((current) => ({
                        ...current,
                        serviceFocus: event.target.value,
                      }))
                    }
                    disabled={disabled}
                    className="min-h-[180px] rounded-[24px]"
                    placeholder={t("company.storyPlaceholder")}
                  />
                </div>
              </div>
            </div>

            <aside className="rounded-[28px] bg-[var(--control-surface-soft)] p-5 ring-1 ring-border/50">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground">
                    {t("company.next")}
                  </p>
                  <h4 className="mt-2 text-lg font-semibold">
                    {t("company.nextTitle")}
                  </h4>
                </div>

                <div className="space-y-2 text-sm text-muted-foreground">
                  <p>{t("company.nextLogo")}</p>
                  <p>{t("company.nextColors")}</p>
                  <p>{t("company.nextCategories")}</p>
                </div>
              </div>
            </aside>
          </div>
        ) : null}

        {step === "brand" ? (
          <div className="space-y-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-2">
                <p className="text-sm font-medium text-muted-foreground">
                  {t("stepNumber", { number: 2 })}
                </p>
                <h3 className="text-2xl font-semibold tracking-tight">
                  {t("brand.title")}
                </h3>
              </div>

              {showRegenerateConfirm ? (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-destructive/8 px-3 py-2 text-sm text-destructive ring-1 ring-destructive/20">
                  <span>{t("brand.regenerateConfirm")}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    className="h-8 rounded-xl px-3"
                    onClick={() => {
                      void applyAiDraft();
                    }}
                    disabled={generating}
                  >
                    {generating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      t("brand.regenerate")
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 rounded-xl px-3"
                    onClick={() => setShowRegenerateConfirm(false)}
                  >
                    {t("brand.cancel")}
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-2xl"
                  onClick={() => setShowRegenerateConfirm(true)}
                  disabled={disabled || generating}
                >
                  {generating ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="mr-2 h-4 w-4" />
                  )}
                  {t("brand.regenerate")}
                </Button>
              )}
            </div>

            <div className="grid gap-3 lg:grid-cols-3">
              {brandOptions.map((option, index) => {
                const isSelected = option.id === selectedBrandOptionId;
                const customerThemeStyle = createCustomerThemeProperties(
                  option.brand_color,
                  option.accent_color,
                ) as CSSProperties;

                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => handleSelectBrandOption(option)}
                    className={cn(
                      "rounded-[28px] p-4 text-left transition ring-1 ring-inset",
                      isSelected
                        ? "bg-[var(--control-copper)] text-[var(--control-ink)] ring-[var(--control-line)]"
                        : "bg-[var(--control-surface-soft)] text-foreground ring-border/50 hover:bg-[var(--control-surface-strong)]",
                    )}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-[11px] uppercase tracking-[0.22em] opacity-70">
                          {t("brand.option", { number: `0${index + 1}` })}
                        </p>
                        <h4 className="mt-2 text-lg font-semibold">
                          {option.name}
                        </h4>
                      </div>
                      {isSelected ? <Check className="mt-1 h-5 w-5" /> : null}
                    </div>

                    <div className="mt-4 flex h-28 items-center justify-center rounded-[24px] bg-white/90 shadow-sm">
                      {option.logo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={option.logo_url}
                          alt={t("brand.logoPreviewAlt", { name: option.name })}
                          className="h-20 w-20 object-contain"
                        />
                      ) : (
                        <span
                          className="flex h-16 w-16 items-center justify-center rounded-2xl text-lg font-semibold text-white"
                          style={{ backgroundColor: option.brand_color }}
                        >
                          {company.name.slice(0, 2).toUpperCase() || "BR"}
                        </span>
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-2">
                      <span
                        className="h-8 w-8 rounded-full ring-1 ring-black/10"
                        style={{ backgroundColor: option.brand_color }}
                      />
                      <span
                        className="h-8 w-8 rounded-full ring-1 ring-black/10"
                        style={{ backgroundColor: option.accent_color }}
                      />
                      <span className="text-xs opacity-70">
                        {option.brand_color}
                      </span>
                    </div>

                    <div
                      className="mt-4 overflow-hidden rounded-[22px] border border-white/10 bg-[var(--customer-dark-surface)] p-3 text-[var(--customer-brand-foreground)]"
                      style={customerThemeStyle}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--customer-dark-muted)]">
                            {t("brand.customerPage")}
                          </p>
                          <p className="mt-1 text-sm font-semibold text-[#fff7e9]">
                            {t("brand.customerPreview")}
                          </p>
                        </div>
                        <span className="rounded-full bg-[var(--customer-brand)] px-3 py-1 text-xs font-semibold text-[var(--customer-brand-foreground)]">
                          {t("brand.order")}
                        </span>
                      </div>
                      <div className="mt-3 h-2 rounded-full bg-[var(--customer-accent)]" />
                      <div className="mt-2 h-2 w-2/3 rounded-full bg-white/18" />
                    </div>

                    <p className="mt-4 text-sm leading-6 opacity-80">
                      {option.summary}
                    </p>
                    {option.color_reason ? (
                      <p className="mt-3 text-xs leading-5 opacity-70">
                        {option.color_reason}
                      </p>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <UtensilsCrossed className="h-4 w-4 text-muted-foreground" />
                    <h4 className="text-lg font-semibold">
                      {t("brand.categoriesTitle")}
                    </h4>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {categorySuggestions.map((category) => {
                    const isSelected = selectedCategoryKeys.includes(
                      category.key,
                    );
                    return (
                      <button
                        key={category.key}
                        type="button"
                        onClick={() =>
                          setSelectedCategoryKeys((current) =>
                            current.includes(category.key)
                              ? current.filter(
                                  (value) => value !== category.key,
                                )
                              : [...current, category.key],
                          )
                        }
                        className={cn(
                          "rounded-full px-4 py-2 text-sm font-medium transition ring-1 ring-inset",
                          isSelected
                            ? "bg-[var(--control-copper)] text-[var(--control-ink)] ring-[var(--control-line)]"
                            : "bg-[var(--control-surface)] text-foreground ring-border/60 hover:bg-[var(--control-surface-strong)]",
                        )}
                      >
                        {getLocalizedCategoryName(previewLanguage, category)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <aside className="space-y-4 rounded-[28px] bg-[var(--control-surface-soft)] p-5 ring-1 ring-border/50">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                    {t("brand.selectedBrand")}
                  </p>
                  <h4 className="text-lg font-semibold">
                    {selectedBrandOption?.name ?? t("brand.chooseDirection")}
                  </h4>
                </div>

                <div className="flex h-28 items-center justify-center rounded-[26px] bg-white ring-1 ring-black/5">
                  {company.logo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={company.logo_url}
                      alt={t("brand.selectedLogoAlt")}
                      className="h-20 w-20 object-contain"
                    />
                  ) : (
                    <Palette className="h-8 w-8 text-muted-foreground" />
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="brand-color">{t("brand.colorLabel")}</Label>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {t("brand.colorHelp")}
                  </p>
                  <div className="flex items-center gap-3">
                    <span
                      className="h-10 w-10 rounded-full ring-1 ring-black/10"
                      style={{
                        backgroundColor: BRAND_COLOR_HEX_RE.test(
                          company.brand_color,
                        )
                          ? company.brand_color
                          : "transparent",
                      }}
                    />
                    <Input
                      id="brand-color"
                      value={company.brand_color}
                      onChange={(event) =>
                        setCompany((current) => ({
                          ...current,
                          brand_color: event.target.value,
                        }))
                      }
                      disabled={disabled}
                      className="h-11 rounded-2xl font-mono"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-2xl"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={disabled}
                  >
                    {uploadingLogo ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <ImagePlus className="mr-2 h-4 w-4" />
                    )}
                    {company.logo_url ? t("brand.replaceLogo") : t("brand.uploadLogo")}
                  </Button>

                  {company.logo_url ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="rounded-2xl text-destructive hover:text-destructive"
                      onClick={() => {
                        setCompany((current) => ({
                          ...current,
                          logo_url: "",
                        }));
                        setBranch((current) => ({
                          ...current,
                          logo_url: "",
                        }));
                      }}
                      disabled={disabled}
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      {t("brand.removeLogo")}
                    </Button>
                  ) : null}
                </div>

                <p className="text-sm leading-6 text-muted-foreground">
                  {t("brand.categoriesSelected", {
                    count: selectedCategories.length,
                  })}
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/avif"
                  className="hidden"
                  onChange={handleLogoSelected}
                  disabled={disabled}
                />
              </aside>
            </div>
          </div>
        ) : null}

        {step === "branch" ? (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-sm font-medium text-muted-foreground">
                  {t("stepNumber", { number: 3 })}
                </p>
                <h3 className="text-2xl font-semibold tracking-tight">
                  {t("branch.title")}
                </h3>
              </div>

              {loadingBranch ? (
                <div className="flex min-h-[280px] items-center justify-center rounded-[28px] bg-[var(--control-surface-soft)] text-sm text-muted-foreground ring-1 ring-border/40">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t("branch.loading")}
                </div>
              ) : branchLoadError ? (
                <div className="flex min-h-[280px] flex-col items-center justify-center rounded-[28px] bg-destructive/8 px-5 text-center text-sm text-destructive ring-1 ring-destructive/20">
                  <AlertCircle className="h-5 w-5" />
                  <p className="mt-3 max-w-md leading-6">{branchLoadError}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-4 rounded-2xl border-destructive/25 text-destructive hover:text-destructive"
                    onClick={() => {
                      void loadStarterBranch();
                    }}
                  >
                    <RefreshCw className="mr-2 h-4 w-4" />
                    {t("branch.retry")}
                  </Button>
                </div>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="branch-name">{t("branch.name")}</Label>
                      <Input
                        id="branch-name"
                        value={branchSetup.branchName}
                        onChange={(event) =>
                          setBranchSetup((current) => ({
                            ...current,
                            branchName: event.target.value,
                          }))
                        }
                        disabled={disabled}
                        className="h-12 rounded-2xl"
                        placeholder={t("branch.namePlaceholder")}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="branch-code">{t("branch.code")}</Label>
                      <Input
                        id="branch-code"
                        value={branchSetup.branchCode}
                        onChange={(event) =>
                          setBranchSetup((current) => ({
                            ...current,
                            branchCode: sanitizeBranchCode(event.target.value),
                          }))
                        }
                        disabled={disabled}
                        className="h-12 rounded-2xl"
                        placeholder={t("branch.codePlaceholder")}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>{t("branch.language")}</Label>
                      <Select
                        value={branch.default_language}
                        onValueChange={(value) =>
                          setBranch((current) => ({
                            ...current,
                            default_language: value as "en" | "ja" | "vi",
                          }))
                        }
                        disabled={disabled}
                      >
                        <SelectTrigger className="h-12 rounded-2xl">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {LANGUAGES.map((language) => (
                            <SelectItem
                              key={language.value}
                              value={language.value}
                            >
                              {language.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="branch-address">{t("branch.address")}</Label>
                      <div className="relative">
                        <MapPin className="absolute left-3 top-4 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="branch-address"
                          value={branchSetup.branchAddress}
                          onChange={(event) =>
                            setBranchSetup((current) => ({
                              ...current,
                              branchAddress: event.target.value,
                            }))
                          }
                          disabled={disabled}
                          className="h-12 rounded-2xl pl-10"
                          placeholder={t("company.addressPlaceholder")}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="branch-phone">{t("branch.phone")}</Label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-4 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="branch-phone"
                          value={branchSetup.branchPhone}
                          onChange={(event) =>
                            setBranchSetup((current) => ({
                              ...current,
                              branchPhone: event.target.value,
                            }))
                          }
                          disabled={disabled}
                          className="h-12 rounded-2xl pl-10"
                          placeholder="+81-3-0000-0000"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="branch-email">{t("branch.email")}</Label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-4 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="branch-email"
                          type="email"
                          value={branchSetup.branchEmail}
                          onChange={(event) =>
                            setBranchSetup((current) => ({
                              ...current,
                              branchEmail: event.target.value,
                            }))
                          }
                          disabled={disabled}
                          className="h-12 rounded-2xl pl-10"
                          placeholder={t("branch.emailPlaceholder")}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <Label>{t("branch.hours")}</Label>
                      </div>
                    </div>

                    <div className="rounded-[28px] bg-[var(--control-surface-soft)] p-4 ring-1 ring-border/40">
                      <OperatingHoursEditor
                        value={branch.opening_hours}
                        onChange={(hours) =>
                          setBranch((current) => ({
                            ...current,
                            opening_hours: hours,
                          }))
                        }
                        disabled={disabled}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            <aside className="space-y-4 rounded-[28px] bg-[var(--control-surface-soft)] p-5 ring-1 ring-border/50">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  {t("branch.inheritsEyebrow")}
                </p>
                <h4 className="text-lg font-semibold">
                  {t("branch.inheritsTitle")}
                </h4>
              </div>

              <p className="text-sm leading-6 text-muted-foreground">
                {t("branch.inheritsBody")}
              </p>

              <div className="flex flex-wrap gap-2">
                {selectedCategories.map((category) => (
                  <span
                    key={category.key}
                    className="rounded-full bg-[var(--control-surface)] px-3 py-1.5 text-sm ring-1 ring-border/60"
                  >
                    {getLocalizedCategoryName(previewLanguage, category)}
                  </span>
                ))}
              </div>

              <div className="rounded-[24px] bg-[var(--control-surface)] p-4 ring-1 ring-border/50">
                <p className="text-sm font-medium">{t("branch.publicHours")}</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {formatOpeningHours(branch.opening_hours)}
                </p>
              </div>
            </aside>
          </div>
        ) : null}

        {step === "review" ? (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-sm font-medium text-muted-foreground">
                  {t("stepNumber", { number: 4 })}
                </p>
                <h3 className="text-2xl font-semibold tracking-tight">
                  {t("review.title")}
                </h3>
              </div>

              <div className="rounded-[28px] bg-[var(--control-surface-soft)] p-5 ring-1 ring-border/40">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                  <h4 className="text-lg font-semibold">{company.name}</h4>
                </div>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">
                  {previewCompanyDescription}
                </p>
                <div className="mt-4 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
                  <p>{company.address || t("review.noCompanyAddress")}</p>
                  <p>{company.phone || t("review.noCompanyPhone")}</p>
                  <p>{company.email || t("review.noCompanyEmail")}</p>
                  <p>
                    {(COUNTRIES as readonly string[]).includes(company.country)
                      ? t(`countries.${company.country as (typeof COUNTRIES)[number]}`)
                      : company.country}{" "}
                    · {company.timezone} · {company.currency}
                  </p>
                </div>
              </div>

              <div className="rounded-[28px] bg-[var(--control-surface-soft)] p-5 ring-1 ring-border/40">
                <div className="flex items-center gap-2">
                  <Store className="h-4 w-4 text-muted-foreground" />
                  <h4 className="text-lg font-semibold">
                    {branchSetup.branchName}
                  </h4>
                </div>
                <p className="mt-3 text-sm font-medium text-foreground">
                  {previewHeroTitle}
                </p>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">
                  {previewHeroSubtitle}
                </p>
                <p className="mt-4 text-sm leading-7 text-muted-foreground">
                  {previewOwnerStory}
                </p>
                <div className="mt-4 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
                  <p>{branchSetup.branchAddress}</p>
                  <p>{branchSetup.branchPhone || t("review.noBranchPhone")}</p>
                  <p>{branchSetup.branchEmail || t("review.noBranchEmail")}</p>
                  <p>{formatOpeningHours(branch.opening_hours)}</p>
                </div>
              </div>
            </div>

            <aside className="space-y-4 rounded-[28px] bg-[var(--control-surface-soft)] p-5 ring-1 ring-border/50">
              <div className="flex h-28 items-center justify-center rounded-[26px] bg-white ring-1 ring-black/5">
                {company.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={company.logo_url}
                    alt={t("review.selectedLogoAlt")}
                    className="h-20 w-20 object-contain"
                  />
                ) : (
                  <Building2 className="h-8 w-8 text-muted-foreground" />
                )}
              </div>

              <div className="flex items-center gap-3">
                <span
                  className="h-10 w-10 rounded-full ring-1 ring-black/10"
                  style={{
                    backgroundColor: BRAND_COLOR_HEX_RE.test(
                      company.brand_color,
                    )
                      ? company.brand_color
                      : "transparent",
                  }}
                />
                <div>
                  <p className="text-sm font-medium">
                    {selectedBrandOption?.name ?? t("review.selectedDirection")}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {company.brand_color}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium">{t("review.sharedCategories")}</p>
                <div className="flex flex-wrap gap-2">
                  {selectedCategories.map((category) => (
                    <span
                      key={category.key}
                      className="rounded-full bg-[var(--control-surface)] px-3 py-1.5 text-sm ring-1 ring-border/60"
                    >
                      {getLocalizedCategoryName(previewLanguage, category)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-[24px] bg-[var(--control-surface)] p-4 ring-1 ring-border/50">
                <p className="text-sm font-medium">{t("review.afterSetup")}</p>
                <ul className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
                  <li>{t("review.afterMenu")}</li>
                  <li>{t("review.afterStaff")}</li>
                  <li>{t("review.afterControl")}</li>
                </ul>
              </div>
            </aside>
          </div>
        ) : null}
      </section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          className="rounded-2xl"
          onClick={handleBack}
          disabled={step === "company" || saving || generating}
        >
          {t("actions.back")}
        </Button>

        <Button
          type="button"
          className="rounded-2xl px-5"
          onClick={() => {
            void handleNext();
          }}
          disabled={saving || generating}
        >
          {generating || saving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <ChevronRight className="mr-2 h-4 w-4" />
          )}
          {saving ? t("actions.saving") : nextButtonLabel}
        </Button>
      </div>
    </div>
  );
}
