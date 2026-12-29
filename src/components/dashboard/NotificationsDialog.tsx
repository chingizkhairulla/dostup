import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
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

function readMobileViewportStyle(): CSSProperties | undefined {
  if (typeof window === "undefined" || window.innerWidth >= 640) return undefined;
  const vv = window.visualViewport;
  if (!vv) return undefined;
  return {
    position: "fixed",
    top: vv.offsetTop,
    left: 0,
    right: 0,
    height: vv.height,
  };
}

/**
 * Notifications (and the support chat) open over whatever section is already on screen —
 * closing returns the reader to it, the same way account settings behave.
 */
const NotificationsDialog = ({ open, onOpenChange, children, mobileNav, title, label, fill = false }: Props) => {
  const { t } = useLanguage();
  const rootRef = useRef<HTMLDivElement | null>(null);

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
  // and the chat input sits right above the keyboard. Compute lazily and sync in useLayoutEffect
  // so even the very first open paints with the final fixed geometry (no layout flip / nav flash).
  const [viewportStyle, setViewportStyle] = useState<CSSProperties | undefined>(readMobileViewportStyle);
  useLayoutEffect(() => {
    if (!open || typeof window === "undefined") return;
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      setViewportStyle(readMobileViewportStyle());
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [open]);

  // iOS Safari/PWA still lets users rubber-band/drag the visual viewport when the keyboard is open,
  // even with body position:fixed and CSS overscroll-behavior. Intercept touchmove on non-scrollable
  // regions and at the top/bottom edges of the chat list so only real message scrolling moves.
  useEffect(() => {
    if (!open || !fill || typeof window === "undefined") return;
    const root = rootRef.current;
    if (!root) return;

    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let axis: "x" | "y" | null = null;
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 1) {
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
        lastX = startX;
        lastY = startY;
        axis = null;
      }
    };
    const onTouchMove = (event: TouchEvent) => {
      if (window.innerWidth >= 640 || event.touches.length !== 1) return;
      const target = event.target as HTMLElement | null;
      const touch = event.touches[0];
      const totalX = touch.clientX - startX;
      const totalY = touch.clientY - startY;
      const stepX = touch.clientX - lastX;
      const stepY = touch.clientY - lastY;
      lastX = touch.clientX;
      lastY = touch.clientY;
      if (!axis && (Math.abs(totalX) > 4 || Math.abs(totalY) > 4)) {
        axis = Math.abs(totalX) > Math.abs(totalY) ? "x" : "y";
      }

      const hScrollEl = target?.closest("[data-chat-scroll-x], input, textarea") as HTMLElement | null;
      if (hScrollEl && root.contains(hScrollEl)) {
        const isEditable = hScrollEl.tagName === "INPUT" || hScrollEl.tagName === "TEXTAREA";
        const maxScrollX = hScrollEl.scrollWidth - hScrollEl.clientWidth;
        const maxScrollY = hScrollEl.scrollHeight - hScrollEl.clientHeight;
        if (!axis) {
          if (maxScrollX <= 1 && maxScrollY <= 1 && !isEditable) {
            event.preventDefault();
          }
          return;
        }
        if (axis === "x") {
          if (isEditable) return;
          if (maxScrollX <= 1) {
            event.preventDefault();
            return;
          }
          const atLeft = hScrollEl.scrollLeft <= 0 && stepX > 0;
          const atRight = hScrollEl.scrollLeft >= maxScrollX - 1 && stepX < 0;
          if (atLeft || atRight) {
            event.preventDefault();
          }
          return;
        }
        if (maxScrollY <= 1) {
          event.preventDefault();
          return;
        }
        const atTop = hScrollEl.scrollTop <= 0 && stepY > 0;
        const atBottom = hScrollEl.scrollTop >= maxScrollY - 1 && stepY < 0;
        if (atTop || atBottom) {
          event.preventDefault();
        }
        return;
      }

      const scrollEl = target?.closest("[data-chat-scroll]") as HTMLElement | null;
      if (!scrollEl || !root.contains(scrollEl)) {
        event.preventDefault();
        return;
      }
      const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight;
      if (maxScroll <= 1) {
        event.preventDefault();
        return;
      }
      const atTop = scrollEl.scrollTop <= 0 && stepY > 0;
      const atBottom = scrollEl.scrollTop >= maxScroll - 1 && stepY < 0;
      if (atTop || atBottom) {
        event.preventDefault();
      }
    };

    root.addEventListener("touchstart", onTouchStart, { passive: true });
    root.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      root.removeEventListener("touchstart", onTouchStart);
      root.removeEventListener("touchmove", onTouchMove);
    };
  }, [open, fill]);

  if (!open || typeof document === "undefined") return null;

  const hasMobileNav = Boolean(mobileNav);

  return createPortal(
    <div
      ref={rootRef}
      className={cn(
        "fixed inset-0 flex items-start justify-center overflow-hidden overscroll-none sm:items-center sm:p-4 md:p-6",
        hasMobileNav ? "z-[38] md:z-[45]" : "z-[45]",
      )}
    >
      <div
        className="login-modal-backdrop hidden sm:block absolute inset-0 touch-none"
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
