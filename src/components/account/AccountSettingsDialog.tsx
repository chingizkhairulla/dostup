import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimplePurchases } from "@/hooks/useSimplePurchases";
import AccountSettingsView, { SettingsSectionKey } from "@/components/account/AccountSettingsView";
import { cn } from "@/lib/utils";

let currentSettingsOpen = false;
const settingsOpenListeners = new Set<(open: boolean) => void>();

export function setAccountSettingsOpenState(open: boolean) {
  if (currentSettingsOpen === open) return;
  currentSettingsOpen = open;
  settingsOpenListeners.forEach((listener) => listener(open));
}

export function useAccountSettingsOpen() {
  const [open, setOpen] = useState(currentSettingsOpen);
  useEffect(() => {
    setOpen(currentSettingsOpen);
    const listener = (next: boolean) => setOpen(next);
    settingsOpenListeners.add(listener);
    return () => {
      settingsOpenListeners.delete(listener);
    };
  }, []);
  return open;
}

export function openAccountSettings(section?: SettingsSectionKey) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("open-account-settings", { detail: { section } })
    );
  }
}

interface AccountSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: "buyer" | "creator" | "school" | "teacher";
  displayName: string;
  createdAt?: Date | string | null;
  userId?: string;
  initialSection?: SettingsSectionKey;
  /** Keeps the persistent bottom nav visible above the dialog on phones instead of cloning it. */
  mobileNav?: ReactNode | boolean;
  /** Skip the open fade-in animation (e.g. when returning directly from /install). */
  instant?: boolean;
}

export const AccountSettingsDialog = ({
  open,
  onOpenChange,
  role,
  displayName,
  createdAt,
  userId,
  initialSection,
  mobileNav,
  instant = false,
}: AccountSettingsDialogProps) => {
  const { t } = useLanguage();
  const { data: purchases, isLoading: purchasesLoading } = useSimplePurchases();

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

  const hasMobileNav = Boolean(mobileNav);

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 flex items-stretch justify-center sm:items-center sm:p-4 md:p-6",
        hasMobileNav ? "z-[38] md:z-[80]" : "z-[80]",
      )}
    >
      {/* Blurred Backdrop — same frosted glass as registration and mode selection */}
      <div
        className={cn(
          "login-modal-backdrop absolute inset-0",
          hasMobileNav && "hidden sm:block",
          instant && "login-modal-backdrop-instant",
        )}
        style={instant ? { animation: "none" } : undefined}
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />

      {/* Modal Dialog Container */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("accountSettings")}
        className={cn(
          "relative z-10 flex h-full w-full flex-col overflow-hidden border-border/80 bg-background shadow-2xl sm:h-[85vh] sm:max-h-[720px] sm:max-w-4xl sm:rounded-2xl sm:border",
          !instant && "motion-safe:animate-fade-in",
        )}
      >
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            hasMobileNav && "pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0",
          )}
        >
          <AccountSettingsView
            role={role}
            displayName={displayName}
            createdAt={createdAt}
            userId={userId}
            purchases={purchases}
            purchasesLoading={purchasesLoading}
            onClose={() => onOpenChange(false)}
            initialSection={initialSection}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default AccountSettingsDialog;
