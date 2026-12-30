import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { playPaymentSound } from "@/hooks/useNotificationPermission";
import { useSellerText } from "@/hooks/useSellerText";

type Pending = { id: string; product?: { title?: string } | null; user?: { name?: string } | null };

/**
 * The seller hears and sees a new buyer as soon as one attaches a receipt. The pending list is
 * polled (it holds only orders with a receipt), so this works the same on a computer and a phone.
 */
export function useNewBuyerAlerts(pending: Pending[] | undefined, ready: boolean) {
  const { t } = useLanguage();
  const st = useSellerText();
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!ready || !pending) return;
    if (!seen.current) {
      // The list as it was on opening is not news.
      seen.current = new Set(pending.map((p) => p.id));
      return;
    }
    const fresh = pending.filter((p) => !seen.current!.has(p.id));
    for (const p of fresh) seen.current.add(p.id);
    if (!fresh.length) return;
    playPaymentSound();
    for (const p of fresh) {
      toast.info(st("newBuyerToastTitle"), {
        description: [p.user?.name, p.product?.title].filter(Boolean).join(" · "),
        duration: 8000,
      });
    }
  }, [pending, ready, t, st]);
}
