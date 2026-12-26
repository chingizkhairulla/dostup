import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { DialogClose } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

/**
 * The cross of a window that saves only by its button. A mouse sees the red hint while it is over
 * the cross and closes the window with the first click. A finger cannot hover, so the first tap
 * shows the hint and the second one closes the window.
 */
export default function UnsavedCloseButton({ disabled }: { disabled?: boolean }) {
  const { t } = useLanguage();
  const [warned, setWarned] = useState(false);
  const touched = useRef(false);
  const cross = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!warned) return;
    const forget = (event: PointerEvent) => {
      if (!cross.current?.contains(event.target as Node)) setWarned(false);
    };
    document.addEventListener("pointerdown", forget);
    return () => document.removeEventListener("pointerdown", forget);
  }, [warned]);
  return (
    <DialogClose
      ref={cross}
      disabled={disabled}
      aria-label={t("close")}
      onPointerDown={(event) => { touched.current = event.pointerType === "touch"; }}
      onClick={(event) => {
        if (!touched.current || warned) return;
        event.preventDefault();
        setWarned(true);
      }}
      className="group absolute right-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:outline-none"
    >
      <X className="h-4 w-4" aria-hidden />
      <span
        role={warned ? "alert" : "tooltip"}
        className={cn(
          "pointer-events-none absolute right-full top-1/2 mr-1 hidden -translate-y-1/2 whitespace-nowrap rounded-lg border border-destructive bg-white px-3 py-1.5 text-xs font-medium text-destructive shadow-sm [@media(hover:hover)]:group-hover:block",
          warned && "block",
        )}
      >
        {t("unsavedChangesHint")}
      </span>
    </DialogClose>
  );
}
