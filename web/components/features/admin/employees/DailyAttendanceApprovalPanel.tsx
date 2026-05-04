"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

type AttendanceStatus = "pending" | "approved" | "rejected" | "correction_pending";

interface DailySummary {
  id: string;
  employee_id: string;
  employee_name: string | null;
  employee_email: string | null;
  work_date: string;
  first_check_in: string | null;
  last_check_out: string | null;
  total_hours: number | null;
  status: AttendanceStatus;
  has_exception: boolean;
  exception_notes: string | null;
}

interface DailyAttendanceApprovalPanelProps {
  restaurantId: string | null;
  initialDate: string;
  tone?: "light" | "dark";
}

const toneClasses = {
  light: {
    panel: "border-[#6B4B32]/12 bg-[#F8EDDA] text-[#2E2117]",
    subPanel: "border-[#6B4B32]/12 bg-[#FFF8EC]",
    tableHead: "bg-[#EAD7BE] text-[#6B4B32]",
    muted: "text-[#7D6A58]",
    button:
      "border-[#B98A5B]/30 bg-[#FFF8EC] text-[#6B4B32] hover:bg-[#F1DDC0]",
  },
  dark: {
    panel:
      "border-[rgba(241,220,196,0.14)] bg-[#1A130D]/72 text-[#FFF8EE] shadow-xl shadow-[#080705]/25 backdrop-blur-xl",
    subPanel: "border-[rgba(241,220,196,0.12)] bg-[#FFF7E9]/8",
    tableHead: "bg-[#2E2117]/92 text-[#E9C7A4]",
    muted: "text-[#C9B7A0]",
    button:
      "border-[rgba(241,220,196,0.18)] bg-[#FFF7E9]/8 text-[#F6E8D3] hover:bg-[#FFF7E9]/14 hover:text-white",
  },
};

function formatTime(value: string | null, locale: string): string {
  if (!value) return "-";
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return value.slice(11, 16);
  }
}

function formatHours(value: number | null): string {
  return value == null ? "-" : `${Number(value).toFixed(1)}h`;
}

export function DailyAttendanceApprovalPanel({
  restaurantId,
  initialDate,
  tone = "dark",
}: DailyAttendanceApprovalPanelProps) {
  const locale = useLocale();
  const t = useTranslations("owner.employees.dailyApproval");
  const styles = toneClasses[tone];
  const [workDate, setWorkDate] = useState(initialDate);
  const [summaries, setSummaries] = useState<DailySummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);

  const pendingCount = useMemo(
    () =>
      summaries.filter(
        (summary) =>
          summary.status === "pending" ||
          summary.status === "correction_pending",
      ).length,
    [summaries],
  );

  const loadSummaries = async () => {
    if (!restaurantId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        restaurant_id: restaurantId,
        date_from: workDate,
        date_to: workDate,
      });
      const response = await fetch(
        `/api/v1/owner/attendance/summaries?${params.toString()}`,
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? t("toasts.loadError"));
      }
      setSummaries(body.summaries ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("toasts.loadError"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSummaries();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId, workDate]);

  const actOnSummary = async (
    summaryId: string,
    action: "approved" | "rejected",
  ) => {
    if (!restaurantId) return;
    setActingId(summaryId);
    try {
      const response = await fetch(
        `/api/v1/owner/attendance/summaries/${summaryId}/approve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, restaurant_id: restaurantId }),
        },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? t("toasts.actionError"));
      }
      toast.success(
        action === "approved" ? t("toasts.approved") : t("toasts.rejected"),
      );
      await loadSummaries();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("toasts.actionError"),
      );
    } finally {
      setActingId(null);
    }
  };

  return (
    <section className={cn("overflow-hidden rounded-[10px] border", styles.panel)}>
      <div className="flex flex-col gap-3 border-b border-current/10 p-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className={cn("text-xs font-semibold uppercase tracking-[0.16em]", styles.muted)}>
            {t("eyebrow")}
          </p>
          <h2 className="mt-1 text-xl font-semibold">{t("title")}</h2>
          <p className={cn("mt-1 text-sm", styles.muted)}>
            {pendingCount > 0
              ? t("pendingHint", { count: pendingCount })
              : t("readyHint")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            type="date"
            value={workDate}
            onChange={(event) => setWorkDate(event.target.value)}
            className={cn("h-10 w-[170px] rounded-[8px]", styles.subPanel)}
          />
          <Button
            type="button"
            variant="outline"
            className={cn("h-10 rounded-[8px]", styles.button)}
            onClick={loadSummaries}
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {t("actions.refresh")}
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {[
                t("table.staff"),
                t("table.checkIn"),
                t("table.checkOut"),
                t("table.hours"),
                t("table.status"),
                t("table.actions"),
              ].map((header, index) => (
                <TableHead
                  key={header}
                  className={cn(index === 5 ? "text-right" : "", styles.tableHead)}
                >
                  {header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {summaries.length > 0 ? (
              summaries.map((summary) => {
                const reviewable =
                  summary.status === "pending" ||
                  summary.status === "correction_pending";
                return (
                  <TableRow key={summary.id} className="border-current/10 hover:bg-current/5">
                    <TableCell className="py-3">
                      <p className="font-semibold">
                        {summary.employee_name ?? t("unknownStaff")}
                      </p>
                      <p className={cn("text-xs", styles.muted)}>
                        {summary.employee_email ?? summary.employee_id}
                      </p>
                      {summary.exception_notes ? (
                        <p className="mt-1 text-xs text-[#B35A1F]">
                          {summary.exception_notes}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="py-3 text-sm tabular-nums">
                      {formatTime(summary.first_check_in, locale)}
                    </TableCell>
                    <TableCell className="py-3 text-sm tabular-nums">
                      {formatTime(summary.last_check_out, locale)}
                    </TableCell>
                    <TableCell className="py-3 text-sm font-semibold tabular-nums">
                      {formatHours(summary.total_hours)}
                    </TableCell>
                    <TableCell className="py-3 text-sm">
                      {t(`status.${summary.status}`)}
                    </TableCell>
                    <TableCell className="py-3 text-right">
                      {reviewable ? (
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 rounded-[8px] bg-emerald-600 text-white hover:bg-emerald-700"
                            onClick={() => actOnSummary(summary.id, "approved")}
                            disabled={actingId === summary.id}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {t("actions.approve")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className={cn("h-8 rounded-[8px]", styles.button)}
                            onClick={() => actOnSummary(summary.id, "rejected")}
                            disabled={actingId === summary.id}
                          >
                            <XCircle className="h-4 w-4" />
                            {t("actions.reject")}
                          </Button>
                        </div>
                      ) : (
                        <span className={cn("text-xs", styles.muted)}>
                          {t("actions.done")}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className={cn("py-10 text-center text-sm", styles.muted)}
                >
                  {loading ? t("loading") : t("empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
