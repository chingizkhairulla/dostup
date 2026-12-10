import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
          <DialogTitle className="break-words">{material?.title}</DialogTitle>
        </DialogHeader>
        <div className="app-scroll max-h-[70vh] overflow-y-auto whitespace-pre-wrap break-words text-sm">
          {material?.content}
        </div>
        <div className="flex justify-end pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1.5 px-2 text-xs"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(material?.content ?? "");
                toast.success(t("materialsCopied"));
              } catch {
                toast.error(t("materialsCopyFailed"));
              }
            }}
          >
            <Copy className="h-3 w-3" />
            {t("copy")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
