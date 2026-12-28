import { useId, useState } from "react";
import { Flag, Loader2 } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import UnsavedCloseButton from "@/components/ui/unsaved-close-button";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { loginPath, loginState } from "@/lib/loginModal";
import { invokeApi, sessionCreds } from "@/lib/sessionApi";
import { cn } from "@/lib/utils";

// The first item is what the server stores; every item is [ru, en, kk].
const REASONS = [
  ["Продукт не соответствует описанию", "Product does not match its description", "Өнім сипаттамасына сай емес"],
  ["Неприемлемый контент", "Inappropriate content", "Орынсыз мазмұн"],
  ["Выдаёт себя за другого человека", "Impersonation", "Өзін басқа адам ретінде көрсету"],
  ["Другая", "Other", "Басқа"],
];

const ERRORS = [
  ["Ваша жалоба уже находится на проверке", "Your report is already being reviewed", "Шағымыңыз тексеріліп жатыр"],
  ["Нельзя пожаловаться на свой профиль", "You cannot report your own profile", "Өз профиліңізге шағымдана алмайсыз"],
  ["Войдите в аккаунт, чтобы подать жалобу", "Sign in to submit a report", "Шағым жіберу үшін аккаунтқа кіріңіз"],
  ["Продавец недоступен", "The seller is unavailable", "Сатушы қолжетімсіз"],
  ["Продавец не найден", "Seller not found", "Сатушы табылмады"],
  ["Продукт не найден", "Product not found", "Өнім табылмады"],
];

interface ReportProductDialogProps {
  productId?: string;
  productTitle: string;
  sellerHandle?: string;
  variant?: "outline" | "ghost" | "secondary";
  size?: "default" | "sm" | "icon";
  className?: string;
}

export function ReportProductDialog({
  productId,
  productTitle,
  sellerHandle,
  variant = "ghost",
  size = "sm",
  className,
}: ReportProductDialogProps) {
  const { status } = useSimpleAuth();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const tr = (ru: string, en: string, kk: string) => (language === "ru" ? ru : language === "kk" ? kk : en);
  const commentId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const needsComment = reason === "Другая";
  const canSubmit = !!reason && (!needsComment || !!comment.trim());

  const changeOpen = (next: boolean) => {
    if (busy) return;
    if (next && status !== "authenticated") {
      navigate(loginPath(location.pathname + location.search), { state: loginState(location) });
      return;
    }
    setOpen(next);
    setReason("");
    setComment("");
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !canSubmit) return;
    setBusy(true);
    try {
      await invokeApi("support-api", {
        ...sessionCreds(),
        action: sellerHandle ? "report_account" : "report_product",
        product_id: productId,
        seller_handle: sellerHandle,
        reason,
        description: comment.trim(),
      }, 0);
      toast.success(tr("Жалоба отправлена", "Report submitted", "Шағым жіберілді"));
      setOpen(false);
    } catch (error) {
      console.error("Report error:", error);
      const known = ERRORS.find(([text]) => error instanceof Error && error.message.includes(text));
      toast.error(known
        ? tr(known[0], known[1], known[2])
        : tr("Не удалось отправить жалобу", "Could not submit the report", "Шағым жіберілмеді"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={size}
          className={cn("bg-background text-destructive hover:bg-destructive/10 hover:text-destructive", className)}
        >
          <Flag className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          <span className="truncate">{tr("Пожаловаться", "Report", "Шағымдану")}</span>
        </Button>
      </DialogTrigger>
      <DialogContent
        hideCloseButton
        className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl p-5 sm:rounded-2xl sm:p-6"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        <UnsavedCloseButton disabled={busy} />
        <form onSubmit={submit} className="min-w-0 space-y-5">
          <DialogHeader className="px-8 text-center sm:text-center">
            <DialogTitle className="leading-snug">
              {sellerHandle
                ? tr("Пожаловаться на продавца", "Report seller", "Сатушыға шағымдану")
                : tr("Пожаловаться на продукт", "Report product", "Өнімге шағымдану")}
            </DialogTitle>
            <DialogDescription className="line-clamp-2 [overflow-wrap:anywhere]">{productTitle}</DialogDescription>
          </DialogHeader>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">
              {tr("Причина жалобы", "Reason for reporting", "Шағым себебі")}
            </legend>
            {REASONS.map(([text, en, kk]) => (
              <label
                key={text}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition-colors",
                  reason === text
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name={`${commentId}-reason`}
                  className="h-4 w-4 shrink-0 appearance-none rounded-full border border-input bg-background checked:border-[5px] checked:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  checked={reason === text}
                  onChange={() => setReason(text)}
                />
                {tr(text, en, kk)}
              </label>
            ))}
          </fieldset>
          <div className="space-y-2">
            <label htmlFor={commentId} className="text-sm font-semibold">
              {needsComment
                ? tr("Опишите, что произошло (обязательно)", "Describe what happened (required)", "Не болғанын сипаттаңыз (міндетті)")
                : tr("Комментарий (необязательно)", "Comment (optional)", "Пікір (міндетті емес)")}
            </label>
            <Textarea
              id={commentId}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              maxLength={4000}
              className="min-h-[120px] resize-none rounded-xl text-base sm:text-sm"
            />
          </div>
          <div className="flex justify-center">
            <Button type="submit" disabled={busy || !canSubmit} className="min-w-0 max-w-full">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <span className="truncate">{tr("Отправить жалобу", "Submit report", "Шағым жіберу")}</span>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export default ReportProductDialog;
