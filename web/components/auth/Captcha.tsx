"use client";

import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  useEffect,
} from "react";
import ReCAPTCHA from "react-google-recaptcha";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { AuthNotice } from "./AuthNotice";
import styles from "./auth.module.css";

export interface CaptchaHandle {
  /** A checked answer works once, so ask again after every refused submit. */
  reset: () => void;
}

/** The normal reCAPTCHA box is 304 px wide and cannot shrink. */
const NORMAL_WIDTH = 304;

export const Captcha = forwardRef<
  CaptchaHandle,
  { onChange: (token: string | null) => void }
>(function Captcha({ onChange }, ref) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const { resolvedTheme } = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<ReCAPTCHA>(null);
  const [size, setSize] = useState<"normal" | "compact" | null>(null);
  const siteKey = process.env.NEXT_PUBLIC_CAPTCHA_SITE_KEY;

  useEffect(() => {
    setSize(
      (box.current?.clientWidth ?? NORMAL_WIDTH) < NORMAL_WIDTH
        ? "compact"
        : "normal",
    );
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      reset: () => {
        widget.current?.reset();
        onChange(null);
      },
    }),
    [onChange],
  );

  return (
    <div ref={box} className={styles.captcha}>
      {!siteKey ? (
        <AuthNotice tone="error">{t("captchaUnavailable")}</AuthNotice>
      ) : (
        size && (
          <ReCAPTCHA
            key={`${size}-${resolvedTheme}`}
            ref={widget}
            sitekey={siteKey}
            size={size}
            hl={locale}
            theme={resolvedTheme === "dark" ? "dark" : "light"}
            onChange={onChange}
            onExpired={() => onChange(null)}
            onErrored={() => onChange(null)}
          />
        )
      )}
    </div>
  );
});
