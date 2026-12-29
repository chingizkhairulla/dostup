import { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";

const CANCELLATION_REASONS = {
  plans_changed: { ru: "Изменились планы", kk: "Жоспарлар өзгерді", en: "Plans changed" },
  felt_unwell: { ru: "Стало плохо", kk: "Жаман болды", en: "Feeling unwell" },
  family: { ru: "Семейные обстоятельства", kk: "Отбасылық жағдайлар", en: "Family circumstances" },
  schedule_changed: { ru: "Поменялся график", kk: "Кестем өзгерді", en: "My schedule changed" },
};

type CancellationReasonKey = keyof typeof CANCELLATION_REASONS;

const TEXTS = {
  ru: { title: "Причина", comment: "Дополнительный комментарий", submit: "Отменить запись" },
  kk: { title: "Себебі", comment: "Қосымша түсініктеме", submit: "Жазбадан бас тарту" },
  en: { title: "Reason", comment: "Additional comment", submit: "Cancel booking" },
};

interface CancellationReasonDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (reasons: string[], comment: string) => void;
  isPending?: boolean;
  title?: string;
}

const CancellationReasonDialog = ({ isOpen, onClose, onConfirm, isPending = false, title }: CancellationReasonDialogProps) => {
  const { language } = useLanguage();
  const text = TEXTS[language];
  const [selectedReasons, setSelectedReasons] = useState<CancellationReasonKey[]>([]);
  const [comment, setComment] = useState("");

  const handleReasonToggle = (reason: CancellationReasonKey) => {
    setSelectedReasons((prev) => (prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason]));
  };

  const handleClose = () => {
    if (isPending) return;
    setSelectedReasons([]);
    setComment("");
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent
        hideCloseButton
        aria-describedby={undefined}
        className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-md gap-4 overflow-y-auto rounded-2xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="text-center text-lg font-semibold">{title || text.title}</DialogTitle>

        <div className="space-y-3">
          {(Object.keys(CANCELLATION_REASONS) as CancellationReasonKey[]).map((key) => (
            <label key={key} className="flex cursor-pointer items-center gap-3 rounded-lg p-2 transition-colors hover:bg-muted/50">
              <Checkbox checked={selectedReasons.includes(key)} onCheckedChange={() => handleReasonToggle(key)} />
              <span className="text-sm">{CANCELLATION_REASONS[key][language]}</span>
            </label>
          ))}
          <Textarea
            placeholder={text.comment}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            className="resize-none"
          />
        </div>

        <Button
          variant="destructive"
          className="mx-auto"
          onClick={() => onConfirm(selectedReasons.map((key) => CANCELLATION_REASONS[key][language]), comment.trim())}
          disabled={isPending || (selectedReasons.length === 0 && comment.trim().length === 0)}
        >
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {text.submit}
        </Button>
      </DialogContent>
    </Dialog>
  );
};

export default CancellationReasonDialog;
