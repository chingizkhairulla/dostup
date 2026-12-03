import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  /** Section bar pinned to the bottom on phones; tapping an item closes the dialog. */
  mobileNav?: ReactNode;
}

/**
 * Notifications open over whatever section is already on screen — closing returns
 * the reader to it, the same way account settings behave.
 */
const NotificationsDialog = ({ open, onOpenChange, children, mobileNav }: Props) => {
  const { t } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[45] flex items-stretch justify-center sm:items-center sm:p-4 md:p-6">
      <div
        className="login-modal-backdrop absolute inset-0"
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("notifications")}
        className="relative z-10 flex h-full w-full flex-col overflow-hidden border-border/80 bg-background shadow-2xl motion-safe:animate-fade-in sm:h-[85vh] sm:max-h-[720px] sm:max-w-2xl sm:rounded-2xl sm:border"
      >
        {/* Back arrow on mobile only; on desktop clicking outside closes the dialog. */}
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4 pt-[env(safe-area-inset-top)] sm:px-5">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t("close")}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-ring sm:hidden"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="truncate text-base font-semibold text-foreground">{t("notifications")}</h2>
        </div>
        <div
          className={cn(
            "app-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4",
            mobileNav && "pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-4",
          )}
        >
          {children}
        </div>
        {mobileNav && <div className="sm:hidden">{mobileNav}</div>}
      </div>
    </div>,
    document.body,
  );
};

export default NotificationsDialog;
