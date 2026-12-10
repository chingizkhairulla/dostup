import { useId, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Flag, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { invokeApi, sessionCreds } from "@/lib/sessionApi";
import { toast } from "sonner";

const OTHER_REASON = "Другая причина";
const REASONS = [
  ["Мошенничество или обман", "Fraud or deception", "Алаяқтық немесе алдау"],
  ["Нарушение авторских прав", "Copyright infringement", "Авторлық құқықты бұзу"],
  ["Несоответствие описанию / некачественный контент", "Misrepresented or low-quality content", "Сипаттамаға сай келмейтін немесе сапасыз мазмұн"],
  ["Запрещенный или оскорбительный материал", "Prohibited or offensive material", "Тыйым салынған немесе қорлайтын материал"],
  ["Спам или ввод в заблуждение", "Spam or misleading content", "Спам немесе жаңылыстыру"],
  [OTHER_REASON, "Other reason", "Басқа себеп"],
];
interface Props {
  productId?: string;
  productTitle: string;
  sellerHandle?: string;
  variant?: "outline" | "ghost" | "secondary";
  size?: "default" | "sm" | "icon";
  className?: string;
}
export function ReportProductDialog(
  {
    productId,
    productTitle,
    sellerHandle,
    variant = "ghost",
    size = "sm",
    className,
  }: Props,
) {
  const { language } = useLanguage();
  const tr = (ru: string, en: string, kk: string) =>
    language === "ru" ? ru : language === "kk" ? kk : en;
  const commentId = useId();
  const [discardArmed, setDiscardArmed] = useState(false);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const other = reason === OTHER_REASON;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason || (other && !comment.trim())) return;
    const credentials = sessionCreds();
    if (!credentials.sessionToken) {
      toast.error(tr("Войдите в аккаунт, чтобы подать жалобу", "Sign in to submit a report", "Шағым жіберу үшін аккаунтқа кіріңіз"));
      return;
    }
    setBusy(true);
    try {
      await invokeApi("support-api", {
        ...credentials,
        action: sellerHandle ? "report_account" : "report_product",
        product_id: productId,
        seller_handle: sellerHandle,
        reason,
        description: comment.trim(),
      }, 0);
      toast.success(tr("Жалоба отправлена", "Report submitted", "Шағым жіберілді"));
      setOpen(false);
      setDiscardArmed(false);
      setReason("");
      setComment("");
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      const schemaUnavailable = message === "REPORTS_UNAVAILABLE" ||
        message.includes("Could not find the table 'public.product_reports' in the schema cache");
      toast.error(
        schemaUnavailable
          ? tr(
            "Отправка жалоб временно недоступна. Попробуйте позже.",
            "Reporting is temporarily unavailable. Please try again later.",
            "Шағым жіберу уақытша қолжетімсіз. Кейінірек қайталап көріңіз.",
          )
          : message || tr("Не удалось отправить жалобу", "Could not submit the report", "Шағым жіберілмеді"),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next && !discardArmed) {
          setDiscardArmed(true);
          return;
        }
        setDiscardArmed(false);
        setOpen(next);
        if (!next) {
          setReason("");
          setComment("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={size}
          className={className}
        >
          <Flag className="mr-2 h-4 w-4" />{tr("Пожаловаться", "Report", "Шағымдану")}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto rounded-xl sm:max-w-lg"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>
              {sellerHandle
                ? tr("Пожаловаться на продавца", "Report seller", "Сатушыға шағымдану")
                : tr("Пожаловаться на продукт", "Report product", "Өнімге шағымдану")}
            </DialogTitle>
            <DialogDescription>{productTitle}</DialogDescription>
          </DialogHeader>
          {discardArmed && (
            <p role="status" className="text-sm text-amber-700">
              {tr("Изменения не сохранятся", "Changes will be lost", "Өзгерістер сақталмайды")}
            </p>
          )}
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">
              {tr("Причина жалобы", "Reason for reporting", "Шағым себебі")}
            </legend>
            {REASONS.map(([text, en, kk]) => (
              <label
                key={text}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${
                  reason === text
                    ? "border-primary bg-primary/5"
                    : "border-border"
                }`}
              >
                <input
                  type="radio"
                  name={`${commentId}-reason`}
                  required
                  checked={reason === text}
                  onChange={() => { setDiscardArmed(false); setReason(text); }}
                />
                {tr(text, en, kk)}
              </label>
            ))}
          </fieldset>
          <div className="space-y-2">
            <label htmlFor={commentId} className="text-sm font-semibold">
              {other
                ? tr("Комментарий (обязательно)", "Comment (required)", "Пікір (міндетті)")
                : tr("Комментарий (необязательно)", "Comment (optional)", "Пікір (міндетті емес)")}
            </label>
            <Textarea
              id={commentId}
              value={comment}
              onChange={(e) => { setDiscardArmed(false); setComment(e.target.value); }}
              required={other}
              maxLength={4000}
              rows={7}
              className="min-h-[180px] resize-y rounded-xl"
            />
          </div>
          <DialogFooter>
            <Button disabled={busy || !reason || (other && !comment.trim())}>
              {busy &&
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {tr("Отправить жалобу", "Submit report", "Шағым жіберу")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export default ReportProductDialog;
