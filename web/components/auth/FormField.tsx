"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./auth.module.css";

interface FormFieldProps extends ComponentProps<"input"> {
  label: string;
  error?: string;
  success?: string;
  helpText?: string;
  loading?: boolean;
  leftIcon?: ReactNode;
}

export function FormField({
  label,
  error,
  success,
  helpText,
  loading,
  leftIcon,
  className,
  id,
  ...props
}: FormFieldProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  const noteId = `${fieldId}-note`;
  const note = error ?? success ?? helpText;

  return (
    <div className={cn(styles.theme, styles.field)}>
      <label htmlFor={fieldId}>{label}</label>
      <div className={styles.control}>
        <input
          id={fieldId}
          className={cn(
            styles.input,
            leftIcon && styles.withLeft,
            loading && styles.withRight,
            className,
          )}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          {...props}
        />
        {leftIcon && (
          <span className={styles.left} aria-hidden="true">
            {leftIcon}
          </span>
        )}
        {loading && (
          <span className={styles.right} aria-hidden="true">
            <Loader2 className="h-4 w-4 animate-spin" />
          </span>
        )}
      </div>
      {note && (
        <p
          id={noteId}
          className={
            error ? styles.fieldError : success ? styles.fieldOk : styles.hint
          }
          role={error ? "alert" : success ? "status" : undefined}
        >
          {note}
        </p>
      )}
    </div>
  );
}
