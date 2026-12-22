"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { AddBranchModal } from "@/components/features/admin/branches/AddBranchModal";
import {
  BranchComparison,
  MonthSummary,
  type Summary,
} from "./control-branches";
import styles from "./owner.module.css";

export function ControlRestaurantsClient({
  data,
  companyPublicSubdomain,
  currency,
}: {
  data: Summary;
  companyPublicSubdomain: string | null;
  currency: string;
}) {
  const t = useTranslations("owner.branches");
  const nav = useTranslations("owner.control.nav");
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const count = data.branches.filter(
    (branch) => branch.onboarded === false,
  ).length;
  return (
    <div className={styles.workspace}>
      <header className={styles.listHeader}>
        <h1>
          {nav("restaurants")} <span>{data.branches.length}</span>
        </h1>
        {data.access.addBranch && (
          <button type="button" onClick={() => setAdding(true)}>
            <Plus size={18} />
            {t("addBranch")}
          </button>
        )}
      </header>
      {count > 0 && (
        <p className={styles.hint}>
          {t("workspace.alerts.setupNeeded", { count })}
        </p>
      )}
      <BranchComparison data={data} currency={currency} full />
      <MonthSummary data={data} currency={currency} />
      {adding && data.access.addBranch && (
        <AddBranchModal
          companyPublicSubdomain={companyPublicSubdomain}
          onClose={() => setAdding(false)}
          onSuccess={() => {
            setAdding(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
