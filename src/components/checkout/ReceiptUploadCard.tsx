import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FileText, Loader2, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { FunctionInvokeError, fetchBuyerReceiptBlob, invokeApi, invokeForm } from "@/lib/sessionApi";
import { toast } from "sonner";
import { RECEIPT_MAX_BYTES, shrinkReceiptImage } from "@/lib/receiptImage";
import { receiptFileFromClipboard, supportedReceiptClipboardMime, withReceiptType } from "@/lib/receiptClipboard";

export type ReceiptSubmission = {
  id: string
  verification_status: "pending" | "confirmed" | "rejected" | "manual_review" | "payment_qr_or_invoice" | "unreadable" | string
  rejection_reason: string | null
  detected_amount?: number | null
  receipt_type?: string
  receipt_mime_type?: string
  receipt_name?: string | null
  created_at?: string
}

const ACCEPT = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "application/pdf"])
const PICKER_ACCEPT = "image/*,application/pdf,.pdf"

const clipboardImageFromHtml = async (html: string): Promise<File | null> => {
  const source = new DOMParser().parseFromString(html, "text/html").querySelector("img")?.getAttribute("src");
  if (!source?.startsWith("data:image/")) return null;
  try {
    const blob = await (await fetch(source)).blob();
    return blob.type.startsWith("image/") ? new File([blob], "receipt-image", { type: blob.type }) : null;
  } catch {
    return null;
  }
};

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
  const pasteTarget = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [pasteError, setPasteError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  const upload = useCallback(async (picked: File) => {
    const file = await shrinkReceiptImage(await withReceiptType(picked));
    if (!ACCEPT.has(file.type)) {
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
    pasteTarget.current?.focus();
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const mime = supportedReceiptClipboardMime(item.types);
        if (mime) {
          const blob = await item.getType(mime);
          await upload(new File([blob], mime === "application/pdf" ? "receipt.pdf" : "receipt-image", { type: mime }));
          return;
        }
        if (item.types.includes("text/html")) {
          const file = await clipboardImageFromHtml(await (await item.getType("text/html")).text());
          if (file) {
            await upload(file);
            return;
          }
        }
      }
    } catch (error) {
      console.debug("Clipboard read failed", error);
    }
    setPasteError(true);
  }, [upload]);

  useEffect(() => {
    const onPaste = async (event: ClipboardEvent) => {
      const inPasteTarget = event.target instanceof Node && Boolean(pasteTarget.current?.contains(event.target));
      const file = receiptFileFromClipboard(event.clipboardData);
      const html = event.clipboardData?.getData("text/html") ?? "";
      if (file || inPasteTarget || html.includes("data:image/")) event.preventDefault();
      const receipt = file ?? await clipboardImageFromHtml(html);
      if (receipt) {
        setPasteError(false);
        void upload(receipt);
      } else if (inPasteTarget) {
        setPasteError(true);
      }
    };
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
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

  const downloadReceipt = async () => {
    if (!submission) return;
    try {
      const blob = await fetchBuyerReceiptBlob(submission.id, sessionToken);
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = submission.receipt_name || t("receiptAttached");
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch {
      toast.error(t("receiptDownloadError"));
    }
  };

  const showCard = Boolean(submission && submission.verification_status !== "rejected" && submission.verification_status !== "payment_qr_or_invoice" && submission.verification_status !== "unreadable");

  return (
    <div className="space-y-3 text-left">
      <p className="text-left text-sm font-medium text-foreground">{t("receiptPasteLabel")}</p>
      {!showCard && (
        <div
          ref={pasteTarget}
          role="textbox"
          tabIndex={0}
          contentEditable
          suppressContentEditableWarning
          inputMode="none"
          onBeforeInput={(event) => event.preventDefault()}
          onDrop={(event) => event.preventDefault()}
          aria-label={t("receiptPasteFallback")}
          data-placeholder={t("receiptPasteFallback")}
          className="flex h-14 w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-muted/20 px-3 text-center text-sm text-foreground before:text-muted-foreground empty:before:content-[attr(data-placeholder)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      )}
      {showCard ? (
        <div className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-background px-3 py-2">
          <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
          <button type="button" onClick={() => void downloadReceipt()} className="min-w-0 flex-1 truncate text-left text-sm text-foreground hover:underline">
            {submission?.receipt_name || `${t("receiptAttached")}${submission?.receipt_mime_type === "application/pdf" ? ".pdf"
              : submission?.receipt_mime_type === "image/jpeg" ? ".jpg"
                : submission?.receipt_mime_type === "image/webp" ? ".webp"
                  : submission?.receipt_mime_type === "image/gif" ? ".gif" : ".png"}`}
          </button>
          {submission && (
            <button type="button" onClick={() => void remove()} disabled={removing || busy} aria-label={t("delete")} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              {removing ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <Button type="button" variant="cta" className="h-12 w-full rounded-2xl" disabled={busy} onClick={() => void takeClipboardFile()}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {t("receiptPaste")}
          </Button>
          {pasteError && <p role="alert" className="text-center text-sm text-muted-foreground">{t("receiptNotCopied")}</p>}
          <input
            ref={fileInput}
            type="file"
            accept={PICKER_ACCEPT}
            aria-label={t("receiptChooseFile")}
            className="hidden"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = "";
              if (picked) void upload(picked);
            }}
          />
          <Button type="button" variant="outline" className="h-12 w-full rounded-2xl" disabled={busy} onClick={() => fileInput.current?.click()}>
            {t("receiptChooseFile")}
          </Button>
        </div>
      )}
    </div>
  );
};

export default ReceiptUploadCard;
