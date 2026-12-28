import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/contexts/LanguageContext";
import { localizeServerMessage } from "@/lib/serverMessages";
import { creatorCreds, invokeApi } from "@/lib/sessionApi";
import type { Language, TranslationKey } from "@/lib/translations";
import { cn } from "@/lib/utils";

export type BuyerDeleteAccess = "trial" | "free" | "paid_until" | "until" | "forever";

export type BuyerDeletePurchase = {
  id: string;
  title: string;
  access: BuyerDeleteAccess;
  date: string | null;
};

type BuyerDeleteStatus = { purchases: BuyerDeletePurchase[] };

interface Props {
  open: boolean;
  profileId: string | null;
  profileType?: "buyer" | "seller";
  deleting: boolean;
  onClose: () => void;
  onConfirmDelete: () => Promise<boolean>;
}

type DeleteProfileStatus = { activeBuyers: number; salesClosed: boolean };

function isLegacyProfileActionError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes("invalid_handle") || msg.includes("unknown_action");
}

function formatAccessDate(iso: string | null, language: Language): string | null {
  if (!iso) return null;
  const parsed = parseISO(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return format(parsed, "d MMMM", { locale: { ru, kk, en: enUS }[language] });
}

function formatPurchaseAccess(
  purchase: BuyerDeletePurchase,
  language: Language,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): string {
  if (purchase.access === "forever") return t("deleteBuyerAccessForever");
  if (purchase.access === "free") return t("deleteBuyerAccessFree");
  if (purchase.access === "trial") return t("deleteBuyerAccessTrial");
  const formatted = formatAccessDate(purchase.date, language);
  if (!formatted) return t("deleteBuyerAccessForever");
  return purchase.access === "paid_until"
    ? t("deleteBuyerAccessPaidUntil", { date: formatted })
    : t("deleteBuyerAccessUntil", { date: formatted });
}

async function fetchStatusViaProducts(): Promise<DeleteProfileStatus> {
  const res = await invokeApi<{ products?: Array<{ id: string }> }>("manage-products", {
    action: "list",
    ...creatorCreds(),
  });
  const products = res.products ?? [];
  if (!products.length) return { activeBuyers: 0, salesClosed: false };
  const statuses = await Promise.all(
    products.map((product) =>
      invokeApi<DeleteProfileStatus>("manage-products", {
        action: "delete_status",
        ...creatorCreds(),
        id: product.id,
      }),
    ),
  );
  return {
    activeBuyers: statuses.reduce((sum, item) => sum + item.activeBuyers, 0),
    salesClosed: statuses.every((item) => item.salesClosed),
  };
}

async function setSalesClosedViaProducts(closed: boolean): Promise<void> {
  const res = await invokeApi<{ products?: Array<{ id: string }> }>("manage-products", {
    action: "list",
    ...creatorCreds(),
  });
  const products = res.products ?? [];
  await Promise.all(
    products.map((product) =>
      invokeApi("manage-products", {
        action: "set_sales_closed",
        ...creatorCreds(),
        id: product.id,
        closed,
      }),
    ),
  );
}

const DeleteProfileDialog = ({
  open,
  profileId,
  profileType = "seller",
  deleting,
  onClose,
  onConfirmDelete,
}: Props) => {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const isBuyer = profileType === "buyer";
  const [salesClosed, setSalesClosed] = useState(false);
  const [savingSales, setSavingSales] = useState(false);
  const [showFinalConfirm, setShowFinalConfirm] = useState(false);

  const deletingRef = useRef(deleting);
  deletingRef.current = deleting;
  const showFinalConfirmRef = useRef(showFinalConfirm);
  showFinalConfirmRef.current = showFinalConfirm;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const historyDepthRef = useRef(0);

  const sellerStatus = useQuery({
    queryKey: ["profile-delete-status", profileId],
    queryFn: async () => {
      try {
        return await invokeApi<DeleteProfileStatus>("manage-profile", {
          action: "delete_profile_status",
          token: localStorage.getItem("creator_token") || "",
          profileId,
        });
      } catch (err) {
        if (isLegacyProfileActionError(err)) {
          return fetchStatusViaProducts();
        }
        throw err;
      }
    },
    enabled: open && !isBuyer && Boolean(profileId),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: (query) => {
      const current = query.state.data;
      return current?.salesClosed && current.activeBuyers > 0 ? 8000 : false;
    },
  });

  const buyerStatus = useQuery({
    queryKey: ["profile-delete-status", "buyer", profileId],
    queryFn: () =>
      invokeApi<BuyerDeleteStatus>("manage-profile", {
        action: "delete_profile_status",
        token: localStorage.getItem("creator_token") || "",
        profileId,
      }),
    enabled: open && isBuyer && Boolean(profileId),
    staleTime: 0,
    gcTime: 0,
  });

  useEffect(() => {
    if (sellerStatus.data) setSalesClosed(sellerStatus.data.salesClosed);
  }, [sellerStatus.data]);

  useEffect(() => {
    if (!open) {
      setShowFinalConfirm(false);
      historyDepthRef.current = 0;
    }
  }, [open]);

  const closeFinalConfirm = useCallback(() => {
    if (deletingRef.current) return;
    showFinalConfirmRef.current = false;
    setShowFinalConfirm(false);
    if (historyDepthRef.current >= 2) {
      historyDepthRef.current -= 1;
      window.history.back();
    }
  }, []);

  const closeBuyerRoot = useCallback(() => {
    if (deletingRef.current) return;
    if (historyDepthRef.current > 0) {
      const steps = historyDepthRef.current;
      historyDepthRef.current = 0;
      window.history.go(-steps);
    }
    onCloseRef.current();
  }, []);

  useEffect(() => {
    if (!open || !isBuyer) return;
    window.history.pushState({ ...(window.history.state ?? {}), deleteBuyerDialog: "root" }, "");
    historyDepthRef.current = 1;

    const handlePopState = (event: PopStateEvent) => {
      if (deletingRef.current) {
        window.history.pushState(
          { ...(window.history.state ?? {}), deleteBuyerDialog: showFinalConfirmRef.current ? "confirm" : "root" },
          "",
        );
        return;
      }
      const stateTag = (event.state as { deleteBuyerDialog?: string } | null)?.deleteBuyerDialog;
      if (showFinalConfirmRef.current) {
        if (stateTag === "confirm") return;
        historyDepthRef.current = Math.max(1, historyDepthRef.current - 1);
        showFinalConfirmRef.current = false;
        setShowFinalConfirm(false);
        return;
      }
      if (stateTag === "root") return;
      historyDepthRef.current = 0;
      onCloseRef.current();
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [open, isBuyer]);

  useEffect(() => {
    if (!open || !isBuyer || !showFinalConfirm) return;
    if (historyDepthRef.current < 2) {
      window.history.pushState({ ...(window.history.state ?? {}), deleteBuyerDialog: "confirm" }, "");
      historyDepthRef.current = 2;
    }
  }, [open, isBuyer, showFinalConfirm]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (!isBuyer) return;
      event.preventDefault();
      if (deletingRef.current) return;
      if (showFinalConfirmRef.current) {
        closeFinalConfirm();
      } else {
        closeBuyerRoot();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, isBuyer, closeFinalConfirm, closeBuyerRoot]);

  const handleSellerDelete = async () => {
    const deleted = await onConfirmDelete();
    if (!deleted) {
      void sellerStatus.refetch();
    }
  };

  const handleBuyerDelete = async () => {
    const deleted = await onConfirmDelete();
    if (deleted) {
      historyDepthRef.current = 0;
    } else {
      void buyerStatus.refetch();
    }
  };

  const toggleSales = async (closed: boolean) => {
    if (!profileId) return;
    setSalesClosed(closed);
    setSavingSales(true);
    try {
      try {
        await invokeApi("manage-profile", {
          action: "set_profile_sales_closed",
          token: localStorage.getItem("creator_token") || "",
          profileId,
          closed,
        });
      } catch (err) {
        if (isLegacyProfileActionError(err)) {
          await setSalesClosedViaProducts(closed);
        } else {
          throw err;
        }
      }
      void queryClient.invalidateQueries({ queryKey: ["profile-delete-status", profileId] });
      queryClient.invalidateQueries({ queryKey: ["creator-products"] });
      queryClient.invalidateQueries({ queryKey: ["product"] });
      queryClient.invalidateQueries({ queryKey: ["catalog"] });
    } catch (e) {
      setSalesClosed(!closed);
      toast.error(e instanceof Error ? localizeServerMessage(e.message, t) : t("saveFailed"));
    } finally {
      setSavingSales(false);
    }
  };

  if (isBuyer) {
    if (!open || typeof document === "undefined") return null;
    const purchases = buyerStatus.data?.purchases ?? [];
    const hasPaidAccess = purchases.some((p) => p.access !== "free" && p.access !== "trial");

    return (
      <>
        {createPortal(
          <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 motion-safe:animate-fade-in">
            <div
              data-testid="delete-profile-backdrop"
              className="absolute inset-0 bg-black/50"
              onClick={closeBuyerRoot}
              aria-hidden="true"
            />
            {buyerStatus.isLoading ? (
              <div
                role="dialog"
                aria-modal="true"
                aria-label={t("deleteProfile")}
                className="relative z-10 w-[calc(100vw-2rem)] max-w-[340px] rounded-2xl border border-[#E3E5E8] bg-white p-6 shadow-xl"
              >
                <div className="flex justify-center py-6">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              </div>
            ) : buyerStatus.isError || !buyerStatus.data ? (
              <div
                role="dialog"
                aria-modal="true"
                aria-label={t("deleteProfile")}
                className="relative z-10 w-[calc(100vw-2rem)] max-w-[340px] space-y-4 rounded-2xl border border-[#E3E5E8] bg-white p-6 text-center shadow-xl"
              >
                <h2 className="text-lg font-semibold tracking-tight text-[#1F2328]">
                  {t("deleteProfile")}
                </h2>
                <p className="text-sm text-[#6B7280]">
                  {buyerStatus.error instanceof Error ? localizeServerMessage(buyerStatus.error.message, t) : t("saveFailed")}
                </p>
                <div className="flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void buyerStatus.refetch()}
                    className="h-10 rounded-xl border-[#E3E5E8] bg-white px-5 text-sm font-medium text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]"
                  >
                    {t("authRetryExchange")}
                  </Button>
                </div>
              </div>
            ) : purchases.length === 0 ? (
              <div
                role="dialog"
                aria-modal="true"
                aria-label={t("deleteProfileSure")}
                className="relative z-10 w-[calc(100vw-2rem)] max-w-[340px] space-y-5 rounded-2xl border border-[#E3E5E8] bg-white p-6 shadow-xl"
              >
                <h2 className="text-center text-lg font-semibold tracking-tight text-[#1F2328]">
                  {t("deleteProfileSure")}
                </h2>
                <button
                  type="button"
                  onClick={() => void handleBuyerDelete()}
                  disabled={deleting}
                  className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-destructive px-4 text-sm font-medium text-white transition-colors hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0 disabled:opacity-60"
                >
                  {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : t("yes")}
                </button>
              </div>
            ) : (
              <div
                role="dialog"
                aria-modal="true"
                aria-label={t("deleteBuyerLoseAccessTitle")}
                className="relative z-10 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md flex-col rounded-2xl border border-[#E3E5E8] bg-white p-6 shadow-xl sm:max-h-[85dvh]"
              >
                <h2 className="shrink-0 text-center text-lg font-semibold tracking-tight text-[#1F2328]">
                  {t("deleteBuyerLoseAccessTitle")}
                </h2>
                <div className="editor-scroll mt-4 min-h-0 flex-1 divide-y divide-[#ECEEF1] overflow-y-auto rounded-xl border border-[#E3E5E8] bg-[#FAFAFA] px-3.5">
                  {purchases.map((purchase) => (
                    <div key={purchase.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-[#1F2328]">
                        {purchase.title}
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-right text-sm text-[#6B7280]">
                        {formatPurchaseAccess(purchase, language, t)}
                      </span>
                    </div>
                  ))}
                </div>
                {hasPaidAccess && (
                  <p className="mt-3 shrink-0 text-center text-sm text-[#6B7280]">
                    {t("deleteBuyerNoAutoRefund")}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setShowFinalConfirm(true)}
                  className="mt-5 inline-flex h-10 w-full shrink-0 items-center justify-center rounded-xl bg-[#FF6B00] px-4 text-sm font-medium text-white transition-transform hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-2"
                >
                  <span className="truncate">{t("deleteBuyerUnderstand")}</span>
                </button>
              </div>
            )}
          </div>,
          document.body,
        )}

        {showFinalConfirm &&
          purchases.length > 0 &&
          createPortal(
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 motion-safe:animate-fade-in">
              <div
                data-testid="delete-profile-confirm-backdrop"
                className="absolute inset-0 bg-black/50"
                onClick={closeFinalConfirm}
                aria-hidden="true"
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-label={t("deleteProfileSure")}
                className="relative z-10 w-[calc(100vw-2rem)] max-w-[340px] space-y-5 rounded-2xl border border-[#E3E5E8] bg-white p-6 shadow-xl"
              >
                <h2 className="text-center text-lg font-semibold tracking-tight text-[#1F2328]">
                  {t("deleteProfileSure")}
                </h2>
                <button
                  type="button"
                  onClick={() => void handleBuyerDelete()}
                  disabled={deleting}
                  className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-destructive px-4 text-sm font-medium text-white transition-colors hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0 disabled:opacity-60"
                >
                  {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : t("yes")}
                </button>
              </div>
            </div>,
            document.body,
          )}
      </>
    );
  }

  const canDelete = sellerStatus.data?.activeBuyers === 0;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !deleting && onClose()}>
      <DialogContent
        hideCloseButton
        overlayClassName="z-[95] bg-black/50"
        className={cn(
          "z-[95] w-[calc(100vw-2rem)] rounded-2xl border border-[#E3E5E8] bg-white p-6 shadow-xl sm:rounded-2xl",
          canDelete ? "max-w-[340px]" : "max-w-md",
        )}
        onEscapeKeyDown={(e) => {
          if (deleting) e.preventDefault();
        }}
        onInteractOutside={(e) => deleting && e.preventDefault()}
      >
        {sellerStatus.isLoading ? (
          <>
            <DialogTitle className="sr-only">{t("deleteProfile")}</DialogTitle>
            <DialogDescription className="sr-only">{t("deleteProfile")}</DialogDescription>
            <div className="flex justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          </>
        ) : sellerStatus.isError || !sellerStatus.data ? (
          <div className="space-y-4 text-center">
            <DialogTitle className="text-lg font-semibold tracking-tight text-[#1F2328]">
              {t("deleteProfile")}
            </DialogTitle>
            <DialogDescription className="text-sm text-[#6B7280]">
              {sellerStatus.error instanceof Error ? localizeServerMessage(sellerStatus.error.message, t) : t("saveFailed")}
            </DialogDescription>
            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => void sellerStatus.refetch()}
                className="h-10 rounded-xl border-[#E3E5E8] bg-white px-5 text-sm font-medium text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]"
              >
                {t("authRetryExchange")}
              </Button>
            </div>
          </div>
        ) : canDelete ? (
          <div className="space-y-5">
            <DialogTitle className="text-center text-lg font-semibold tracking-tight text-[#1F2328]">
              {t("deleteProfileSure")}
            </DialogTitle>
            <DialogDescription className="sr-only">{t("deleteProfileSure")}</DialogDescription>
            <button
              type="button"
              onClick={() => void handleSellerDelete()}
              disabled={deleting}
              className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-destructive px-4 text-sm font-medium text-white transition-colors hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0 disabled:opacity-60"
            >
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : t("yes")}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <DialogTitle className="text-center text-lg font-semibold leading-snug tracking-tight text-[#1F2328]">
              {t("deleteProfileBlocked")}
            </DialogTitle>
            <DialogDescription className="sr-only">{t("endSales")}</DialogDescription>
            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-[#E3E5E8] bg-[#FAFAFA] p-4 transition-colors hover:bg-[#F6F7F8]">
              <span className="space-y-1">
                <span className="block text-sm font-semibold text-[#1F2328]">{t("endSales")}</span>
                <span className="block text-sm leading-relaxed text-[#6B7280]">{t("endProfileSalesNote")}</span>
              </span>
              <Switch
                checked={salesClosed}
                disabled={savingSales}
                onCheckedChange={(v) => void toggleSales(v)}
                className="mt-0.5 shrink-0"
              />
            </label>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default DeleteProfileDialog;
