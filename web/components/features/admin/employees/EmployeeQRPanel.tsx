"use client";
// EmployeeQRPanel
//
// Displays the secure QR credential for an employee and allows managers to
// rotate it. The credential token is rendered as a QR code image using
// react-qr-code. Employees scan this with the kiosk / manager device to
// check in or out.

import { useState, useCallback, useRef } from "react";
import { useTranslations } from "next-intl";
import QRCode from "react-qr-code";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, RefreshCw, QrCode, AlertTriangle, Download } from "lucide-react";
import { toast } from "sonner";
import useSWR from "swr";

interface CredentialData {
  id: string;
  employee_id: string;
  token: string;
  manual_code: string | null;
  is_active: boolean;
  issued_at: string;
  expires_at: string | null;
}

interface EmployeeQRPanelProps {
  employeeId: string;
  employeeName: string;
  restaurantId?: string;
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

function toSafeFileName(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "employee";
}

export default function EmployeeQRPanel({
  employeeId,
  employeeName,
  restaurantId,
}: EmployeeQRPanelProps) {
  const t = useTranslations("owner.employees.qrPanel");
  const [isRotating, setIsRotating] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const qrCardRef = useRef<HTMLDivElement | null>(null);
  const credentialUrl = restaurantId
    ? `/api/v1/owner/employees/${employeeId}/qr-credential?restaurant_id=${restaurantId}`
    : `/api/v1/owner/employees/${employeeId}/qr-credential`;

  const { data, error, isLoading, mutate } = useSWR<{ credential: CredentialData | null }>(
    credentialUrl,
    fetcher
  );

  const credential = data?.credential ?? null;

  const handleIssue = useCallback(async () => {
    setIsRotating(true);
    try {
      const res = await fetch(credentialUrl, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? t("errors.issueFailed"));
      toast.success(t("notifications.issued"));
      mutate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errors.issueFailed"));
    } finally {
      setIsRotating(false);
    }
  }, [credentialUrl, t, mutate]);

  const handleRotate = useCallback(async () => {
    if (!confirm(t("confirmRotate"))) return;
    setIsRotating(true);
    try {
      const res = await fetch(credentialUrl, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? t("errors.rotateFailed"));
      toast.success(t("notifications.rotated"));
      mutate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errors.rotateFailed"));
    } finally {
      setIsRotating(false);
    }
  }, [credentialUrl, t, mutate]);

  const handleDownload = useCallback(async () => {
    if (!qrCardRef.current) return;
    setIsDownloading(true);
    try {
      const { toPng } = await import("html-to-image");
      const dataUrl = await toPng(qrCardRef.current, {
        cacheBust: true,
        pixelRatio: 3,
        backgroundColor: "#FFF8EC",
      });
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `${toSafeFileName(employeeName)}-attendance-qr-card.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success(t("notifications.downloaded"));
    } catch (err) {
      console.error("Failed to download employee QR portrait", err);
      toast.error(t("errors.downloadFailed"));
    } finally {
      setIsDownloading(false);
    }
  }, [employeeName, t]);

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <QrCode className="h-4 w-4" />
          {t("title")}
        </CardTitle>
        <CardDescription>{t("description", { name: employeeName })}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{t("errors.loadFailed")}</AlertDescription>
          </Alert>
        )}

        {!isLoading && !error && !credential && (
          <div className="flex flex-col items-center gap-4 py-6 text-center">
            <p className="text-sm text-muted-foreground">{t("noCredential")}</p>
            <Button onClick={handleIssue} disabled={isRotating}>
              {isRotating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("actions.issue")}
            </Button>
          </div>
        )}

        {!isLoading && !error && credential && (
          <div className="flex flex-col items-center gap-4">
            {/* QR code — the token is the scannable value */}
            <div
              ref={qrCardRef}
              className="flex aspect-[3/4] w-full max-w-[320px] flex-col items-center rounded-[18px] border border-[#D8C2A4] bg-[#FFF8EC] p-5 text-center shadow-sm"
            >
              <div className="w-full">
                <p className="text-base font-semibold text-[#2E2117]">{employeeName}</p>
                <p className="mt-1 text-xs text-[#7D6A58]">{t("businessCardHint")}</p>
              </div>
              <div className="mt-5 rounded-[14px] border border-[#E6D7BE] bg-white p-4">
                <QRCode value={credential.token} size={210} />
              </div>
              {credential.manual_code ? (
                <div className="mt-auto w-full rounded-[12px] bg-[#2E2117] px-3 py-3 text-[#FFF8EE]">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#E9C7A4]">
                    {t("manualCode")}
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold tracking-[0.18em]">
                    {credential.manual_code}
                  </p>
                </div>
              ) : null}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleDownload}
              disabled={isDownloading}
              className="w-full"
            >
              {isDownloading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Download className="mr-2 h-4 w-4" />
              )}
              {isDownloading ? t("actions.downloading") : t("actions.download")}
            </Button>

            <div className="text-center space-y-1">
              <p className="text-xs text-muted-foreground">
                {t("issuedAt", { date: new Date(credential.issued_at).toLocaleDateString() })}
              </p>
              {credential.expires_at && (
                <p className="text-xs text-muted-foreground">
                  {t("expiresAt", { date: new Date(credential.expires_at).toLocaleDateString() })}
                </p>
              )}
            </div>

            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="text-xs">
                {t("rotateWarning")}
              </AlertDescription>
            </Alert>

            <Button
              variant="outline"
              size="sm"
              onClick={handleRotate}
              disabled={isRotating}
              className="w-full"
            >
              {isRotating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              {isRotating ? t("actions.rotating") : t("actions.rotate")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
