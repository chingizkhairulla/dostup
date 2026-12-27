import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";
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
import { toast } from "sonner";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useLanguage } from "@/contexts/LanguageContext";
import { loginPath, loginState } from "@/lib/loginModal";
import { invokeApi } from "@/lib/sessionApi";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";

const REPORT_REASONS = {
  ru: [
    "Мошенничество или обман",
    "Нарушение авторских прав",
    "Несоответствие описанию / некачественный контент",
    "Запрещенный или оскорбительный материал",
    "Спам или ввод в заблуждение",
    "Другая причина",
  ],
  kk: [
    "Алаяқтық немесе алдау",
    "Авторлық құқықты бұзу",
    "Сипаттамаға сай келмейтін немесе сапасыз мазмұн",
    "Тыйым салынған немесе қорлайтын материал",
    "Спам немесе жаңылыстыру",
    "Басқа себеп",
  ],
  en: [
    "Fraud or deception",
    "Copyright infringement",
    "Misrepresented or low-quality content",
    "Prohibited or offensive material",
    "Spam or misleading content",
    "Other reason",
  ],
};

interface ReportProductDialogProps {
  productId?: string;
  sellerHandle?: string;
  productTitle: string;
  variant?: "outline" | "ghost" | "secondary";
  size?: "default" | "sm" | "icon";
  className?: string;
}

export const ReportProductDialog = ({
  productId,
  sellerHandle,
  productTitle,
  variant = "ghost",
  size = "sm",
  className,
}: ReportProductDialogProps) => {
  const { status } = useSimpleAuth();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const reportLabel = language === "kk" ? "Шағымдану" : language === "ru" ? "Пожаловаться" : "Report";
  const [open, setOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const askedBeforeLogin = params.has("report");

  // A guest pressed «Пожаловаться» and came back signed in: the window opens by itself.
  useEffect(() => {
    if (!askedBeforeLogin || status !== "authenticated") return;
    setOpen(true);
    setParams((prev) => { const next = new URLSearchParams(prev); next.delete("report"); return next; }, { replace: true });
  }, [askedBeforeLogin, status, setParams]);
  const [selectedReason, setSelectedReason] = useState(0);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    try {
      await invokeApi("support-api", {
        action: sellerHandle ? "report_seller" : "report_product",
        seller_handle: sellerHandle,
        product_id: productId,
        reason: REPORT_REASONS.ru[selectedReason],
        description: description.trim() || undefined,
      });

      toast.success(language === "kk" ? "Шағым жіберілді" : language === "ru" ? "Жалоба отправлена" : "Report submitted");
      setOpen(false);
      setDescription("");
      setSelectedReason(0);
    } catch (err: any) {
      console.error("Report error:", err);
      toast.error(language === "kk" ? "Шағым жіберілмеді" : language === "ru" ? "Не удалось отправить жалобу" : "Could not submit the report");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (next && status !== "authenticated") {
        const back = new URLSearchParams(location.search);
        back.set("report", "1");
        navigate(loginPath(`${location.pathname}?${back}`), { state: loginState(location) });
        return;
      }
      setOpen(next);
    }}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={size}
          className={cn("bg-background text-destructive hover:bg-destructive/10 hover:text-destructive", className)}
          title={reportLabel}
        >
          <Flag className="w-3.5 h-3.5 text-destructive mr-1.5" />
          <span className="text-sm text-destructive">
            {reportLabel}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent hideCloseButton className="w-[calc(100%-2rem)] max-w-md rounded-2xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{reportLabel}</DialogTitle>
            <DialogDescription>{productTitle}</DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <label className="text-xs font-semibold text-foreground block">
              {language === "kk" ? "Шағым себебі" : language === "ru" ? "Причина жалобы" : "Reason"}
            </label>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {REPORT_REASONS[language].map((r, index) => (
                <label
                  key={r}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                    selectedReason === index
                      ? "border-primary bg-primary/5 font-medium text-foreground"
                      : "border-border hover:bg-muted/40 text-muted-foreground"
                  }`}
                >
                  <input
                    type="radio"
                    name="report_reason"
                    checked={selectedReason === index}
                    onChange={() => setSelectedReason(index)}
                    className="text-primary focus:ring-primary h-3.5 w-3.5"
                  />
                  <span>{r}</span>
                </label>
              ))}
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="text-xs font-semibold text-foreground block">
                {language === "kk" ? "Қосымша ақпарат (міндетті емес)" : language === "ru" ? "Подробности (необязательно)" : "Details (optional)"}
              </label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="text-xs rounded-xl"
              />
            </div>

          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="bg-[#FF6B00] hover:bg-[#E86000] text-white rounded-xl"
            >
              {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {language === "kk" ? "Шағым жіберу" : language === "ru" ? "Отправить жалобу" : "Submit report"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ReportProductDialog;
