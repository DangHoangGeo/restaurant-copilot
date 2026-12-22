import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Clock3 } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./auth.module.css";

const ICONS = { error: AlertCircle, ok: CheckCircle2, wait: Clock3 } as const;

/** A result the person must see. Errors interrupt a screen reader; others wait. */
export function AuthNotice({
  tone,
  children,
}: {
  tone: keyof typeof ICONS;
  children: ReactNode;
}) {
  const Icon = ICONS[tone];
  return (
    <div
      className={cn(styles.theme, styles.notice)}
      data-tone={tone}
      role={tone === "error" ? "alert" : "status"}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
