"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { AppLocale } from "@/i18n/locales";
import { readSuggestion, type AiSuggestion } from "./ai-suggestion";
import { BrandStep } from "./brand-step";
import { Notice, type StepProps } from "./setup-fields";
import {
  buildSetupPayload,
  resolveForm,
  SETUP_STEPS,
  setupProblems,
  type SetupCompany,
  type SetupEdits,
  type SetupStep,
  type StarterBranch,
} from "./setup-form";
import {
  BranchStep,
  CompanyStep,
  hoursSummary,
  ReviewStep,
} from "./setup-steps";
import { readDraft, useSetupDraft } from "./use-setup-draft";
import styles from "./setup.module.css";

const API = "/api/v1/owner/organization";
type Failure = "expired" | "denied" | "invalid" | "unconfirmed";

const stepFromUrl = (): SetupStep | null => {
  const step = new URLSearchParams(window.location.search).get(
    "step",
  ) as SetupStep | null;
  return step && SETUP_STEPS.includes(step) ? step : null;
};

export interface ControlOnboardingContentProps {
  locale: AppLocale;
  /** Names the draft kept on this device. */
  organizationId: string;
  publicAddress: string | null;
  company: SetupCompany;
}

export function ControlOnboardingContent({
  locale,
  organizationId,
  publicAddress,
  company,
}: ControlOnboardingContentProps) {
  const t = useTranslations("owner.setup");
  const format = useFormatter();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<SetupStep>("company");
  const [edits, setEdits] = useState<SetupEdits>({});
  const [suggestion, setSuggestion] = useState<AiSuggestion | null>(null);
  const [branch, setBranch] = useState<StarterBranch | null>(null);
  const [branchStatus, setBranchStatus] = useState<
    "loading" | "ready" | "failed"
  >("loading");
  const [logoStatus, setLogoStatus] = useState<"idle" | "uploading" | "failed">(
    "idle",
  );
  const [aiStatus, setAiStatus] = useState<"idle" | "working" | "failed">(
    "idle",
  );
  const [checked, setChecked] = useState<SetupStep[]>([]);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const draftKey = `control_setup_${organizationId}_v2`;

  const form = useMemo(
    () => resolveForm(company, branch, edits),
    [company, branch, edits],
  );
  const draft = useSetupDraft(draftKey, { step, edits, suggestion }, ready);
  const update = useCallback(
    (changes: SetupEdits) =>
      setEdits((current) => ({ ...current, ...changes })),
    [],
  );

  useEffect(() => {
    const saved = readDraft(draftKey);
    if (saved) {
      setEdits(saved.edits);
      setSuggestion(saved.suggestion);
    }
    const first = stepFromUrl() ?? saved?.step ?? "company";
    setStep(first);
    window.history.replaceState(window.history.state, "", `?step=${first}`);
    setReady(true);
    // The phone's Back button returns to the previous step, not out of setup.
    const onBack = () => setStep(stepFromUrl() ?? "company");
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [draftKey]);

  const loadBranch = useCallback(async () => {
    setBranchStatus("loading");
    try {
      const response = await fetch(`${API}/onboarding/starter-branch`);
      if (response.status === 401) setFailure("expired");
      if (!response.ok) throw new Error("starter branch unavailable");
      const { restaurant } = (await response.json()) as {
        restaurant: StarterBranch;
      };
      setBranch(restaurant);
      setBranchStatus("ready");
    } catch {
      setBranchStatus("failed");
    }
  }, []);
  useEffect(() => void loadBranch(), [loadBranch]);

  const goTo = useCallback((next: SetupStep) => {
    setStep(next);
    setFailure((current) => (current === "invalid" ? null : current));
    window.history.pushState(null, "", `?step=${next}`);
  }, []);

  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const problems = useMemo(() => setupProblems(form), [form]);
  const problem: StepProps["problem"] = (field) => {
    const found = problems.find((item) => item.field === field);
    return found && checked.includes(found.step)
      ? t(`problems.${found.key}`)
      : undefined;
  };

  const showProblem = (field: string) => {
    // Wait for the step and its messages to render before moving focus.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const target = body.current?.querySelector<HTMLElement>(
          `[data-field="${field}"]`,
        );
        target?.scrollIntoView({ block: "center" });
        target?.focus({ preventScroll: true });
      }),
    );
  };

  const uploadLogo = async (file: File) => {
    setLogoStatus("uploading");
    try {
      const data = new FormData();
      data.set("file", file);
      const response = await fetch(`${API}/logo`, {
        method: "POST",
        body: data,
      });
      if (response.status === 401) setFailure("expired");
      const { url } = (await response.json()) as { url?: string };
      if (!response.ok || !url) throw new Error("logo upload failed");
      update({ logo_url: url });
      setLogoStatus("idle");
    } catch {
      setLogoStatus("failed");
    }
  };

  const askAi = async () => {
    setAiStatus("working");
    try {
      const story =
        form[`owner_story_${locale}`] ||
        form.owner_story_vi ||
        form.owner_story_ja ||
        form.owner_story_en;
      const response = await fetch(`${API}/onboarding/ai-generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: form.name,
          branchName: form.branch_name || undefined,
          ownerLanguage: locale,
          ownerIntro: story,
          specialties: story,
          openingHours: hoursSummary(
            form.opening_hours,
            (day) => day,
            "closed",
          ).join(", "),
          city: form.address || form.branch_address || undefined,
        }),
      });
      if (response.status === 401) setFailure("expired");
      const next = response.ok ? readSuggestion(await response.json()) : null;
      if (next) setSuggestion(next);
      setAiStatus(next ? "idle" : "failed");
    } catch {
      setAiStatus("failed");
    }
  };

  const finish = async () => {
    if (!branch) return;
    // A lost answer must never cost the owner what they typed.
    draft.save();
    setSaving(true);
    setFailure(null);
    try {
      const response = await fetch(`${API}/onboarding`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildSetupPayload(form, branch.id)),
      });
      if (!response.ok) {
        setFailure(
          response.status === 401
            ? "expired"
            : response.status === 403
              ? "denied"
              : response.status === 400
                ? "invalid"
                : "unconfirmed",
        );
        setSaving(false);
        return;
      }
      const result = (await response.json().catch(() => ({}))) as {
        alreadyCompleted?: boolean;
      };
      draft.clear();
      if (result.alreadyCompleted) toast.info(t("messages.alreadyCompleted"));
      else toast.success(t("messages.completed"));
      router.push(`/${locale}/control/overview`);
      router.refresh();
    } catch {
      setFailure("unconfirmed");
      setSaving(false);
    }
  };

  const index = SETUP_STEPS.indexOf(step);
  const next = () => {
    const blocking = problems.filter((item) =>
      step === "review" ? true : item.step === step,
    );
    if (blocking.length) {
      setChecked((current) => [
        ...new Set([...current, ...blocking.map((item) => item.step)]),
      ]);
      if (blocking[0].step !== step) goTo(blocking[0].step);
      showProblem(blocking[0].field);
      return;
    }
    if (step === "review") void finish();
    else goTo(SETUP_STEPS[index + 1]);
  };

  const needsBranch = step === "branch" || step === "review";
  const waitingForBranch = needsBranch && branchStatus !== "ready";
  const stepProps: StepProps = { form, locale, update, problem, goTo };
  const draftText =
    draft.state.status === "saved"
      ? t("draft.saved", {
          time: format.dateTime(draft.state.at, {
            hour: "2-digit",
            minute: "2-digit",
          }),
        })
      : t(`draft.${draft.state.status}`);

  return (
    <div className={styles.setup} aria-busy={!ready}>
      <ol
        className={styles.steps}
        aria-label={t("progress", { number: index + 1 })}
      >
        {SETUP_STEPS.map((item, position) => (
          <li
            key={item}
            aria-current={item === step ? "step" : undefined}
            data-done={position < index || undefined}
          >
            <button
              type="button"
              onClick={() => goTo(item)}
              disabled={position >= index}
            >
              <span aria-hidden="true">
                {position < index ? <Check /> : position + 1}
              </span>
              {t(`steps.${item}.label`)}
            </button>
          </li>
        ))}
      </ol>

      <header className={styles.heading}>
        <h2 ref={heading} tabIndex={-1}>
          {t(`steps.${step}.title`)}
        </h2>
        <p>{t(`steps.${step}.hint`)}</p>
        {step === "company" && publicAddress ? (
          <p>{t("company.publicAddress", { address: publicAddress })}</p>
        ) : null}
      </header>

      <div ref={body}>
        {waitingForBranch ? (
          branchStatus === "loading" ? (
            <p className={styles.loading} role="status">
              <Loader2 className="animate-spin" aria-hidden="true" />{" "}
              {t("branch.loading")}
            </p>
          ) : (
            <Notice tone="error">
              <p>{t("branch.loadFailed")}</p>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => void loadBranch()}
              >
                {t("branch.retry")}
              </button>
            </Notice>
          )
        ) : step === "company" ? (
          <CompanyStep {...stepProps} />
        ) : step === "brand" ? (
          <BrandStep
            {...stepProps}
            logo={{
              status: logoStatus,
              upload: (file) => void uploadLogo(file),
            }}
            ai={{
              status: aiStatus,
              suggestion,
              ask: () => void askAi(),
              dismiss: () => setSuggestion(null),
            }}
          />
        ) : step === "branch" ? (
          <BranchStep {...stepProps} />
        ) : (
          <ReviewStep {...stepProps} />
        )}
      </div>

      {failure ? (
        <Notice tone="error">
          <p>{t(`failures.${failure}`)}</p>
          {failure === "expired" ? (
            <Link href={`/${locale}/login?reason=expired`}>
              {t("failures.signIn")}
            </Link>
          ) : null}
        </Notice>
      ) : null}

      <footer className={styles.footer}>
        <p role="status" data-warn={draft.state.status === "off" || undefined}>
          {draftText}
        </p>
        <div>
          {index > 0 ? (
            <button
              type="button"
              className={styles.secondary}
              onClick={() => goTo(SETUP_STEPS[index - 1])}
              disabled={saving}
            >
              {t("actions.back")}
            </button>
          ) : null}
          <button
            type="button"
            className={styles.primary}
            onClick={next}
            disabled={
              !ready || saving || waitingForBranch || logoStatus === "uploading"
            }
          >
            {saving ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : null}
            {saving
              ? t("actions.saving")
              : t(`actions.${step === "review" ? "finish" : "next"}`)}
          </button>
        </div>
      </footer>
    </div>
  );
}
