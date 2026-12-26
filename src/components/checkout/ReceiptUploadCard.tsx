import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FileText, Loader2, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { FunctionInvokeError, invokeApi, invokeForm } from "@/lib/sessionApi";
import { toast } from "sonner";
import { RECEIPT_MAX_BYTES, shrinkReceiptImage } from "@/lib/receiptImage";

export type ReceiptSubmission = {
  id: string
  verification_status: "pending" | "confirmed" | "rejected" | "manual_review" | "payment_qr_or_invoice" | "unreadable" | string
  rejection_reason: string | null
  detected_amount?: number | null
  receipt_type?: string
  receipt_mime_type?: string
  created_at?: string
}

const ACCEPT = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"])

type Props = {
  purchaseId: string
  sessionToken: string
  submission: ReceiptSubmission | null
  onSubmitted: (result: {
    verification_status: string
    purchase_status: string
    rejection_reason: string | null
    expected_amount?: number
    detected_amount?: number | null
    submission: ReceiptSubmission | null
  }) => void
}

const ReceiptUploadCard = ({ purchaseId, sessionToken, submission, onSubmitted }: Props) => {
  const { t } = useLanguage();
  const pasteTarget = useRef<HTMLTextAreaElement>(null);
  const [pasteError, setPasteError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  const upload = useCallback(async (picked: File) => {
    const file = await shrinkReceiptImage(picked);
    if (!ACCEPT.has(file.type) && !file.type.startsWith("image/")) {
      toast.error(t("receiptUnsupportedType"));
      return;
    }
    if (!file.size || file.size > RECEIPT_MAX_BYTES) {
      toast.error(file.size ? t("receiptTooLarge") : t("receiptUploadFailed"));
      return;
    }

    setBusy(true);
    setPasteError(false);
    try {
      const form = new FormData();
      form.append("sessionToken", sessionToken);
      form.append("purchaseId", purchaseId);
      form.append("file", file);
      const result = await invokeForm<{
        verification_status: string
        purchase_status: string
        rejection_reason: string | null
        expected_amount?: number
        detected_amount?: number | null
        submission: ReceiptSubmission | null
      }>("submit-payment-receipt", form, { "x-dostup-session": sessionToken });
      onSubmitted(result);
      if (result.verification_status === "manual_review") toast.success(t("receiptSentToast"));
      else if (result.verification_status === "rejected") toast.error(t("receiptRejectedGeneric"));
    } catch (err) {
      const message = err instanceof FunctionInvokeError ? err.message : err instanceof Error ? err.message : t("receiptUploadFailed");
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }, [onSubmitted, purchaseId, sessionToken, t]);

  const takeClipboardFile = useCallback(async () => {
    setPasteError(false);
    if (navigator.clipboard?.read) {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const mime = item.types.find((type) => ACCEPT.has(type) || type.startsWith("image/"));
          if (!mime) continue;
          const blob = await item.getType(mime);
          await upload(new File([blob], mime === "application/pdf" ? "receipt.pdf" : "receipt.png", { type: mime }));
          return;
        }
        setPasteError(true);
        return;
      } catch (error) {
        console.debug("Clipboard read requires paste fallback", error);
      }
    }
    pasteTarget.current?.focus();
    pasteTarget.current?.select();
    setPasteError(false);
  }, [upload]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = [...(event.clipboardData?.items ?? [])];
      const item = items.find((entry) => ACCEPT.has(entry.type) || entry.type.startsWith("image/"));
      const file = item?.getAsFile();
      if (!file) {
        if (event.target === pasteTarget.current) setPasteError(true);
        return;
      }
      event.preventDefault();
      setPasteError(false);
      void upload(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [upload]);

  const remove = async () => {
    if (!submission) return;
    setRemoving(true);
    try {
      await invokeApi("checkout", { action: "remove_payment_receipt", purchaseId, submissionId: submission.id, sessionToken });
      onSubmitted({ verification_status: "pending", purchase_status: "pending", rejection_reason: null, submission: null });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("saveFailed"));
    } finally {
      setRemoving(false);
    }
  };

  const showCard = Boolean(submission && submission.verification_status !== "rejected" && submission.verification_status !== "payment_qr_or_invoice" && submission.verification_status !== "unreadable");

  return (
    <div className="space-y-3 text-left">
      <p className="text-center text-sm font-medium text-foreground">{t("receiptPasteLabel")}</p>
      <textarea
        ref={pasteTarget}
        aria-label={t("receiptPaste")}
        className="fixed left-1/2 top-1/2 h-px w-px -translate-x-1/2 opacity-0"
      />
      {showCard ? (
        <div className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-background px-3 py-2">
          <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-sm text-foreground">
            {t("receiptAttached")}{submission?.receipt_mime_type === "application/pdf" ? ".pdf" : ".png"}
          </span>
          {submission && (
            <button type="button" onClick={() => void remove()} disabled={removing || busy} aria-label={t("delete")} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              {removing ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <Button type="button" className="min-w-32" disabled={busy} onClick={() => void takeClipboardFile()}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {t("receiptPaste")}
          </Button>
          {pasteError && <p className="text-sm text-muted-foreground">{t("receiptNotCopied")}</p>}
        </div>
      )}
    </div>
  );
};

export default ReceiptUploadCard;
