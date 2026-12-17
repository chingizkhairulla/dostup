import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";

export default function TextMaterialDialog({
  material,
  onClose,
}: {
  material: { title: string; content?: string | null } | null;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  return (
    <Dialog open={!!material} onOpenChange={(open) => !open && onClose()}>
      <DialogContent hideCloseButton className="w-[calc(100%-2rem)] max-w-2xl rounded-2xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className={material?.title?.trim() ? "break-words" : "sr-only"}>
            {material?.title?.trim() || t("materialsText")}
          </DialogTitle>
        </DialogHeader>
        <div className="app-scroll max-h-[70vh] overflow-y-auto whitespace-pre-wrap break-words text-sm">
          {material?.content}
        </div>
      </DialogContent>
    </Dialog>
  );
}
