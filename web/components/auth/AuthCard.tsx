import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "./auth.module.css";

interface AuthCardProps {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  headerActions?: ReactNode;
}

export function AuthCard({
  title,
  description,
  children,
  className,
  headerActions,
}: AuthCardProps) {
  return (
    <section className={cn(styles.theme, styles.card, className)}>
      <div className={styles.heading}>
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {headerActions}
      </div>
      <div className={styles.stack}>{children}</div>
    </section>
  );
}
