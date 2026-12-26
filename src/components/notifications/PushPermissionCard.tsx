import { useState } from "react";
import { Bell, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { pushSupported, registerPushToken } from "@/lib/firebase";

interface Props {
  userId?: string;
  role: "creator" | "student" | "teacher";
}

const isIPhone = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

/**
 * Top of the notifications window: turns on pushes for this device. The browser asks for
 * permission only from a tap, so this button is the one place that asks.
 */
const PushPermissionCard = ({ userId, role }: Props) => {
  const { t } = useLanguage();
  const [permission, setPermission] = useState(() => (pushSupported() ? Notification.permission : null));
  const [busy, setBusy] = useState(false);

  if (!userId) return null;

  // iPhone shows web pushes only in the app added to the Home Screen.
  if (permission === null) {
    if (!isIPhone()) return null;
    return <p className="mb-4 rounded-xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">{t("pushIphoneHint")}</p>;
  }
  if (permission === "granted") return null;
  if (permission === "denied") {
    return <p className="mb-4 rounded-xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">{t("pushBlocked")}</p>;
  }

  const enable = async () => {
    setBusy(true);
    const ok = await registerPushToken(userId, role, true);
    setBusy(false);
    setPermission(Notification.permission);
    if (ok) toast.success(t("pushEnabled"));
    else if (Notification.permission !== "denied") toast.error(t("pushEnableFailed"));
  };

  return (
    <div className="mb-4 flex items-center gap-3 rounded-xl border border-border bg-background px-4 py-3">
      <Bell className="h-5 w-5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 text-sm text-foreground">{t("pushEnableText")}</p>
      <button
        type="button"
        onClick={() => void enable()}
        disabled={busy}
        className="flex h-9 shrink-0 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-transform hover:scale-105 disabled:opacity-70"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : t("pushEnableButton")}
      </button>
    </div>
  );
};

export default PushPermissionCard;
