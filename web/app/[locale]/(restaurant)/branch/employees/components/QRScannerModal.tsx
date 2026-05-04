"use client";
import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";

type QRScanFeedback = { ok: boolean; message: string };

interface QRScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (decodedText: string) => void | QRScanFeedback | Promise<void | QRScanFeedback>;
  continuous?: boolean;
  // employeeId?: string; // Not used for now, QR code should contain employeeId
}

const QR_READER_ELEMENT_ID = "qr-reader-region";
const SCAN_FEEDBACK_VISIBLE_MS = 30_000;
const scannerConfig = {
  fps: 10,
  qrbox: { width: 250, height: 250 },
  aspectRatio: 1.0,
};

export default function QRScannerModal({
  isOpen,
  onClose,
  onScanSuccess,
  continuous = false,
}: QRScannerModalProps) {
  const t = useTranslations("owner.employees.qrScannerModal");
  const qrScannerRef = useRef<Html5Qrcode | null>(null);
  const startSequenceRef = useRef(0);
  const scanInProgressRef = useRef(false);
  const feedbackTimeoutRef = useRef<number | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanFeedback, setScanFeedback] = useState<QRScanFeedback | null>(null);
  const [isProcessingScan, setIsProcessingScan] = useState(false);
  const [isScannerInitialized, setIsScannerInitialized] = useState(false);

  const stopScanner = async () => {
    const scanner = qrScannerRef.current;
    if (!scanner) return;

    try {
      if (scanner.isScanning) {
        await scanner.stop();
      }
    } catch (error) {
      console.error("QRScanner: Error stopping scanner", error);
    }

    try {
      scanner.clear();
    } catch (error) {
      console.error("QRScanner: Error clearing scanner", error);
    }

    qrScannerRef.current = null;
    scanInProgressRef.current = false;
    setIsProcessingScan(false);
    setIsScannerInitialized(false);
  };

  const clearFeedbackTimeout = () => {
    if (feedbackTimeoutRef.current === null) return;
    window.clearTimeout(feedbackTimeoutRef.current);
    feedbackTimeoutRef.current = null;
  };

  useEffect(() => {
    if (!isOpen) {
      startSequenceRef.current += 1;
      clearFeedbackTimeout();
      void stopScanner();
      return;
    }

    const sequence = startSequenceRef.current + 1;
    startSequenceRef.current = sequence;
    setScanError(null);
    setScanFeedback(null);
    clearFeedbackTimeout();
    setIsProcessingScan(false);
    setIsScannerInitialized(false);

    const timeout = window.setTimeout(() => {
      if (startSequenceRef.current !== sequence) return;

      const readerElement = document.getElementById(QR_READER_ELEMENT_ID);
      if (!readerElement) {
        setScanError(t("errors.startError"));
        return;
      }

      let scanner: Html5Qrcode;
      try {
        scanner = new Html5Qrcode(QR_READER_ELEMENT_ID, { verbose: false });
        qrScannerRef.current = scanner;
      } catch (error) {
        console.error("QRScanner: Error initializing scanner:", error);
        setScanError(t("errors.startError"));
        return;
      }

      const toFeedback = (result: void | QRScanFeedback): QRScanFeedback => {
        if (
          result &&
          typeof result === "object" &&
          "ok" in result &&
          "message" in result
        ) {
          return result;
        }
        return { ok: true, message: t("notifications.scanComplete") };
      };

      const processDecodedText = async (decodedText: string) => {
        setIsProcessingScan(true);
        setScanFeedback({
          ok: true,
          message: t("notifications.scanSuccess"),
        });
        try {
          const result = toFeedback(await onScanSuccess(decodedText));
          setScanFeedback(result);
          return result;
        } catch (error) {
          const result = {
            ok: false,
            message:
              error instanceof Error
                ? error.message
                : t("notifications.scanApiError"),
          };
          setScanFeedback(result);
          return result;
        } finally {
          setIsProcessingScan(false);
        }
      };

      const handleDecoded = (decodedText: string) => {
        if (scanInProgressRef.current) return;
        scanInProgressRef.current = true;
        clearFeedbackTimeout();

        if (!continuous) {
          void stopScanner().finally(async () => {
            const result = await processDecodedText(decodedText);
            if (result.ok) {
              feedbackTimeoutRef.current = window.setTimeout(() => {
                onClose();
              }, SCAN_FEEDBACK_VISIBLE_MS);
            } else {
              scanInProgressRef.current = false;
            }
          });
          return;
        }

        try {
          scanner.pause(true);
        } catch {
          // Some browsers/camera states can race with pause. The in-flight
          // guard still prevents duplicate attendance writes.
        }

        processDecodedText(decodedText).finally(() => {
          feedbackTimeoutRef.current = window.setTimeout(() => {
            if (startSequenceRef.current !== sequence || !qrScannerRef.current) {
              scanInProgressRef.current = false;
              return;
            }
            try {
              qrScannerRef.current.resume();
            } catch (error) {
              console.error("QRScanner: Error resuming scanner", error);
            }
            scanInProgressRef.current = false;
          }, SCAN_FEEDBACK_VISIBLE_MS);
        });
      };
      const handleDecodeError = () => {
        // Non-fatal scan attempts happen continuously while the camera is open.
      };
      const startCamera = async () => {
        try {
          await scanner.start(
            { facingMode: "environment" },
            scannerConfig,
            handleDecoded,
            handleDecodeError,
          );
          return;
        } catch (environmentError) {
          const cameras = await Html5Qrcode.getCameras().catch(() => []);
          if (cameras.length === 0) {
            throw environmentError;
          }
          await scanner.start(
            cameras[0].id,
            scannerConfig,
            handleDecoded,
            handleDecodeError,
          );
        }
      };

      startCamera()
        .then(() => {
          if (startSequenceRef.current !== sequence) {
            void stopScanner();
            return;
          }
          setIsScannerInitialized(true);
        })
        .catch((error) => {
          console.error("QRScanner: Error starting scanner:", error);
          if (startSequenceRef.current !== sequence) return;

          const errorName =
            error instanceof Error && error.name ? error.name : String(error);
          const errorMessage =
            error instanceof Error && error.message ? `: ${error.message}` : "";
          if (errorName.includes("NotAllowedError")) {
            setScanError(t("errors.permissionDenied"));
          } else if (errorName.includes("NotFoundError")) {
            setScanError(t("errors.noCameraFound"));
          } else {
            setScanError(`${t("errors.startError")}${errorMessage}`);
          }
          setIsScannerInitialized(false);
          void stopScanner();
        });
    }, 0);

    return () => {
      window.clearTimeout(timeout);
      clearFeedbackTimeout();
      startSequenceRef.current += 1;
      void stopScanner();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Ensure cleanup on component unmount
  useEffect(() => {
    return () => {
      startSequenceRef.current += 1;
      clearFeedbackTimeout();
      void stopScanner();
    };
  }, []);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        <div className="my-4">
          <div className="relative">
            <div
              id={QR_READER_ELEMENT_ID}
              className={
                isScannerInitialized
                  ? "min-h-[250px] w-full overflow-hidden rounded-[10px] border border-emerald-500/45"
                  : "min-h-[250px] w-full overflow-hidden rounded-[10px] border border-dashed border-[#B98A5B]/45"
              }
            />
            {(isProcessingScan || scanFeedback) && (
              <Alert
                variant={scanFeedback?.ok === false ? "destructive" : "default"}
                className={
                  scanFeedback?.ok === false
                    ? "absolute inset-x-3 bottom-3 z-10 border-red-300 bg-red-50 text-red-950 shadow-xl"
                    : "absolute inset-x-3 bottom-3 z-10 border-emerald-300 bg-emerald-50 text-emerald-950 shadow-xl"
                }
                role="status"
                aria-live="polite"
              >
                {isProcessingScan ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : scanFeedback?.ok === false ? (
                  <AlertTriangle className="h-4 w-4" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <AlertTitle>
                  {isProcessingScan
                    ? t("notifications.processingTitle")
                    : scanFeedback?.ok === false
                      ? t("notifications.errorTitle")
                      : t("notifications.successTitle")}
                </AlertTitle>
                <AlertDescription className="font-medium">
                  {scanFeedback?.message ?? t("notifications.scanSuccess")}
                </AlertDescription>
              </Alert>
            )}
          </div>
          {!isScannerInitialized && !scanError && (
            <p className="text-sm text-muted-foreground text-center mt-2">{t("initializing")}</p>
          )}
          {scanError && (
            <Alert variant="destructive" className="mt-4">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>{t("errors.scanErrorTitle")}</AlertTitle>
              <AlertDescription>{scanError}</AlertDescription>
            </Alert>
          )}
        </div>
        <DialogFooter className="sm:justify-between">
          <DialogClose asChild>
            <Button type="button" variant="outline">
              <XCircle className="mr-2 h-4 w-4" />{t("actions.close")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
