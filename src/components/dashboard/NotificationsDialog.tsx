import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  /** Keeps the persistent bottom nav visible above the dialog on phones instead of cloning it. */
  mobileNav?: ReactNode | boolean;
  /** Bar title; "Notifications" by default. */
  title?: ReactNode;
  /** Accessible name when the title is not plain text. */
  label?: string;
  /** The content fills the window and scrolls itself (a chat with its own input). */
  fill?: boolean;
}

/**
 * Notifications (and the support chat) open over whatever section is already on screen —
 * closing returns the reader to it, the same way account settings behave.
 */
const NotificationsDialog = ({ open, onOpenChange, children, mobileNav, title, label, fill = false }: Props) => {
  const { t } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const isPhone = typeof window !== "undefined" && window.innerWidth < 640;
    const body = document.body;
    const html = document.documentElement;
    const prevOverflow = body.style.overflow;
    const prevHtmlOverflow = html.style.overflow;
    const prevPosition = body.style.position;
    const prevTop = body.style.top;
    const prevLeft = body.style.left;
    const prevRight = body.style.right;
    const prevWidth = body.style.width;
    const scrollY = window.scrollY;

    body.style.overflow = "hidden";
    if (isPhone && fill) {
      // iOS Safari/PWA ignores body overflow:hidden when the on-screen keyboard is open.
      // Pinning body with a negative top prevents dragging the page/viewport behind the chat.
      html.style.overflow = "hidden";
      body.style.position = "fixed";
      body.style.top = `-${scrollY}px`;
      body.style.left = "0";
      body.style.right = "0";
      body.style.width = "100%";
    }

    return () => {
      body.style.overflow = prevOverflow;
      if (isPhone && fill) {
        html.style.overflow = prevHtmlOverflow;
        body.style.position = prevPosition;
        body.style.top = prevTop;
        body.style.left = prevLeft;
        body.style.right = prevRight;
        body.style.width = prevWidth;
        window.scrollTo(0, scrollY);
      }
    };
  }, [open, fill]);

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

  // On phones the on-screen keyboard shrinks the visible area (an installed iOS app scrolls the
  // whole page up instead). Pin the window to what is actually visible so the header stays put
  // and the chat input sits right above the keyboard.
  const [viewportStyle, setViewportStyle] = useState<CSSProperties | undefined>(undefined);
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      if (window.innerWidth >= 640) {
        setViewportStyle(undefined);
        return;
      }
      setViewportStyle({
        position: "fixed",
        top: vv.offsetTop,
        left: 0,
        right: 0,
        height: vv.height,
      });
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const hasMobileNav = Boolean(mobileNav);

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 flex items-start justify-center overscroll-none sm:items-center sm:p-4 md:p-6",
        hasMobileNav ? "z-[38] md:z-[45]" : "z-[45]",
      )}
    >
      <div
        className="login-modal-backdrop absolute inset-0 touch-none"
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={label ?? (typeof title === "string" ? title : t("notifications"))}
        style={viewportStyle}
        className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none border-border/80 bg-background shadow-2xl motion-safe:animate-fade-in sm:h-[85vh] sm:max-h-[720px] sm:max-w-2xl sm:rounded-2xl sm:border"
      >
        {/* Back arrow on the left on phones, matching the settings window; on a computer the
            window floats over the page and closes with a click beside it or Esc. */}
        <div className="flex h-14 shrink-0 touch-none items-center gap-2 border-b border-border px-2 pt-[env(safe-area-inset-top)] sm:px-4">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t("close")}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-ring sm:hidden"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          {title && typeof title !== "string" ? (
            <div className="min-w-0 flex-1">{title}</div>
          ) : (
            <h2 className="truncate text-base font-semibold text-foreground">{title ?? t("notifications")}</h2>
          )}
        </div>
        <div
          className={cn(
            "min-h-0 flex-1 overscroll-contain",
            fill ? "flex flex-col" : "app-scroll overflow-y-auto px-4 py-4 touch-pan-y",
            hasMobileNav &&
              (fill ? "pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0" : "pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-4"),
          )}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default NotificationsDialog;
