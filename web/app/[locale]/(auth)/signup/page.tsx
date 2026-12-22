"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import {
  AuthCard,
  AuthNotice,
  Captcha,
  FormField,
  PasswordInput,
  PolicyAgreement,
  authStyles,
  type CaptchaHandle,
} from "@/components/auth";
import {
  signUpErrorKey,
  signUpFieldErrorKey,
  suggestSubdomain,
} from "@/components/auth/auth-errors";
import { PRICING_PLANS } from "@/config/pricing";
import { signupSchema } from "@/shared/schemas/signup";

type SignupFormInputs = z.infer<typeof signupSchema>;

export default function SignupPage() {
  const t = useTranslations("auth");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const searchParams = useSearchParams();
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [addressEdited, setAddressEdited] = useState(false);
  const captcha = useRef<CaptchaHandle>(null);
  const locale = useLocale() as SignupFormInputs["defaultLanguage"];
  const [subdomainAvailability, setSubdomainAvailability] = useState<
    "checking" | "available" | "not-available" | null
  >(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    watch,
    setError,
    clearErrors,
    setValue,
    getValues,
  } = useForm<SignupFormInputs>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      name: "",
      subdomain: "",
      email: "",
      password: "",
      confirmPassword: "",
      defaultLanguage: locale,
      selectedPlan: "starter",
      selectedBillingCycle: "monthly",
      captchaToken: "",
      policyAgreement: false,
    },
  });

  const subdomainValue = watch("subdomain");
  const passwordValue = watch("password");
  const confirmPasswordValue = watch("confirmPassword");
  const policyAgreementValue = watch("policyAgreement");

  const suggestAddress = () => {
    if (addressEdited) return;
    const suggestion = suggestSubdomain(getValues("name"));
    setValue("subdomain", suggestion.length >= 3 ? suggestion : "");
  };

  const updateCaptcha = useCallback(
    (token: string | null) => {
      setCaptchaToken(token);
      setValue("captchaToken", token ?? undefined);
      if (token) clearErrors("captchaToken");
    },
    [clearErrors, setValue],
  );

  useEffect(() => {
    setSubdomainAvailability(null);
    clearErrors("subdomain");
    if (!subdomainValue) return;
    let active = true;
    const timer = setTimeout(async () => {
      setSubdomainAvailability("checking");
      let refusal: string | null;
      try {
        const response = await fetch(
          `/api/v1/restaurant/check-subdomain?subdomain=${encodeURIComponent(subdomainValue)}`,
        );
        const data = (await response.json()) as { available?: boolean };
        if (response.ok) refusal = data.available ? null : "not_available";
        else
          refusal = response.status === 400 ? "invalid_format" : "check_failed";
      } catch {
        refusal = "check_failed";
      }
      // A slower answer about an earlier address must not replace this one.
      if (!active) return;
      setSubdomainAvailability(refusal ? "not-available" : "available");
      if (refusal)
        setError("subdomain", {
          type: "manual",
          message: t(`subdomainErrors.${refusal}`),
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [subdomainValue, t, setError, clearErrors]);

  useEffect(() => {
    const queryPlan = searchParams.get("plan");
    const queryBilling = searchParams.get("billing");
    const savedPlan = window.localStorage.getItem("selectedPlan");
    const savedBilling = window.localStorage.getItem("selectedBillingCycle");
    const plan = queryPlan || savedPlan || "starter";
    const billingCycle = queryBilling || savedBilling || "monthly";

    if (plan === "starter" || plan === "growth" || plan === "enterprise") {
      setValue("selectedPlan", plan);
    }
    if (billingCycle === "monthly" || billingCycle === "yearly") {
      setValue("selectedBillingCycle", billingCycle);
    }
  }, [searchParams, setValue]);

  const onSubmit = async (data: SignupFormInputs) => {
    setErrorKey(null);
    if (subdomainAvailability !== "available") {
      setError(
        "subdomain",
        {
          type: "manual",
          message: t(
            subdomainAvailability === "checking"
              ? "subdomainChecking"
              : "subdomainErrors.check_failed",
          ),
        },
        { shouldFocus: true },
      );
      return;
    }
    if (!captchaToken) {
      setError("captchaToken", {
        type: "manual",
        message: t("captchaRequired"),
      });
      return;
    }

    try {
      const response = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.name,
          subdomain: data.subdomain,
          email: data.email,
          password: data.password,
          defaultLanguage: data.defaultLanguage,
          selectedPlan: data.selectedPlan,
          selectedBillingCycle: data.selectedBillingCycle,
          policyAgreement: data.policyAgreement,
          captchaToken,
        }),
      });
      const result = (await response.json().catch(() => null)) as {
        redirect?: string;
        error?: string;
      } | null;
      if (response.ok && result?.redirect) {
        router.push(result.redirect);
        return;
      }
      setErrorKey(signUpErrorKey(response.status, result?.error ?? ""));
    } catch {
      // The request may have arrived: signing in tells, registering again would not.
      setErrorKey("signup.uncertain");
    }
    captcha.current?.reset();
  };

  const selectedPlan = watch("selectedPlan") || "starter";
  const selectedBillingCycle = watch("selectedBillingCycle") || "monthly";

  const fieldError = (field: keyof SignupFormInputs): string | undefined => {
    const problem = errors[field];
    if (!problem) return undefined;
    if (problem.type === "manual" && problem.message) return problem.message;
    return t(signUpFieldErrorKey(field, getValues()));
  };

  return (
    <AuthCard title={t("signup.title")} description={t("signup.description")}>
      <form
        onSubmit={handleSubmit(onSubmit)}
        className={authStyles.stack}
        noValidate
      >
        <FormField
          label={t("signup.companyNameLabel")}
          autoComplete="organization"
          {...register("name", { onChange: suggestAddress })}
          error={fieldError("name")}
          placeholder={t("signup.companyNamePlaceholder")}
        />
        <FormField
          label={t("signup.companySubdomainLabel")}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          {...register("subdomain", { onChange: () => setAddressEdited(true) })}
          error={fieldError("subdomain")}
          placeholder={t("signup.companySubdomainPlaceholder")}
          loading={subdomainAvailability === "checking"}
          success={
            subdomainAvailability === "available"
              ? t("signup.addressAvailable", {
                  address: `${subdomainValue}.coorder.ai`,
                })
              : undefined
          }
          helpText={t("signup.addressHelp", {
            address: `${subdomainValue || "photokyo"}.coorder.ai`,
          })}
        />
        <FormField
          label={t("emailLabel")}
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          {...register("email")}
          error={fieldError("email")}
          helpText={t("signup.emailHelp")}
        />
        <PasswordInput
          label={t("passwordLabel")}
          autoComplete="new-password"
          {...register("password")}
          value={passwordValue}
          showStrengthIndicator={false}
          error={fieldError("password")}
        />
        <PasswordInput
          label={t("confirmPasswordLabel")}
          autoComplete="new-password"
          {...register("confirmPassword")}
          value={confirmPasswordValue}
          showStrengthIndicator={false}
          showRequirements={false}
          confirmPassword={passwordValue}
          error={fieldError("confirmPassword")}
        />

        <div className={authStyles.field}>
          <span id="signup-plan" className={authStyles.legend}>
            {t("signup.planLabel")}
          </span>
          <div
            role="radiogroup"
            aria-labelledby="signup-plan"
            className={authStyles.options}
          >
            {PRICING_PLANS.map((plan) => {
              const price =
                selectedBillingCycle === "yearly"
                  ? plan.price.yearly
                  : plan.price.monthly;
              return (
                <button
                  key={plan.id}
                  type="button"
                  role="radio"
                  aria-checked={selectedPlan === plan.id}
                  className={authStyles.option}
                  onClick={() =>
                    setValue(
                      "selectedPlan",
                      plan.id as SignupFormInputs["selectedPlan"],
                    )
                  }
                >
                  {plan.name}
                  {price != null && (
                    <small>
                      {t("signup.pricePerMonth", { price: `$${price}` })}
                    </small>
                  )}
                </button>
              );
            })}
          </div>
          <div
            role="radiogroup"
            aria-label={t("signup.billingCycleLabel")}
            className={authStyles.options}
          >
            {(["monthly", "yearly"] as const).map((cycle) => (
              <button
                key={cycle}
                type="button"
                role="radio"
                aria-checked={selectedBillingCycle === cycle}
                className={authStyles.option}
                onClick={() => setValue("selectedBillingCycle", cycle)}
              >
                {t(
                  cycle === "monthly"
                    ? "signup.billingMonthly"
                    : "signup.billingYearly",
                )}
              </button>
            ))}
          </div>
          <p className={authStyles.hint}>{t("signup.planSelectedNote")}</p>
        </div>

        <div className={authStyles.field}>
          <label htmlFor="signup-language">
            {tCommon("defaultLanguageLabel")}
          </label>
          <select
            id="signup-language"
            className={authStyles.input}
            {...register("defaultLanguage")}
          >
            {(["vi", "ja", "en"] as const).map((language) => (
              <option key={language} value={language}>
                {tCommon(`languageOption.${language}`)}
              </option>
            ))}
          </select>
        </div>

        <PolicyAgreement
          checked={policyAgreementValue}
          onCheckedChange={(checked) =>
            setValue("policyAgreement", checked, {
              shouldValidate: Boolean(errors.policyAgreement),
            })
          }
          error={fieldError("policyAgreement")}
        />

        <div className={authStyles.field}>
          <Captcha ref={captcha} onChange={updateCaptcha} />
          {errors.captchaToken && (
            <p className={authStyles.fieldError} role="alert">
              {errors.captchaToken.message}
            </p>
          )}
        </div>

        {errorKey && <AuthNotice tone="error">{t(errorKey)}</AuthNotice>}

        <button
          type="submit"
          disabled={isSubmitting}
          className={authStyles.primary}
        >
          {isSubmitting && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t(isSubmitting ? "registering" : "registerButton")}
        </button>
        <p className={authStyles.row}>
          {t("signup.haveAccount")}
          <Link href={`/${locale}/login`} className={authStyles.link}>
            {t("loginButton")}
          </Link>
        </p>
      </form>
    </AuthCard>
  );
}
