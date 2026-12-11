import type { ReactNode } from "react";
import { useState, useEffect, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock, Loader2, X, Check, ChevronRight, ChevronDown, Download } from "lucide-react";
import { formatPriceTenge } from "@/lib/catalog";
import { useLanguage } from "@/contexts/LanguageContext";
import { creatorCreds, invokeApi, fetchCreatorReceiptBlob } from "@/lib/sessionApi";
import { needsCreatorReview } from "@/lib/paymentReview";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import MediaViewer from "@/components/media/MediaViewer";
import { cn } from "@/lib/utils";

import { getDemoAselPendingPurchase, getMockPendingPurchases, setDemoDecision } from "@/lib/mockBuyersData";

export type CreatorPendingPurchase = {
  id: string;
  amount: number;
  status: string;
  created_at: string;
  product_id: string;
  user?: { id: string; name: string; phone: string } | null;
  product?: { id?: string; title: string };
  latest_submission?: {
    id: string;
    verification_status: string;
  } | null;
};

export function useCreatorPendingPurchases(creatorName: string | null) {
  return useQuery({
    queryKey: ["creator-pending-purchases", creatorName],
    queryFn: async () => {
      let products: { id: string; title: string }[] = [];
      let purchasesData: (CreatorPendingPurchase & { user?: { id: string; name: string; phone: string } | null })[] = [];

      try {
        const [productsRes, purchasesRes] = await Promise.all([
          invokeApi<{ products: { id: string; title: string }[] }>("manage-products", {
            action: "list",
            ...creatorCreds(),
          }),
          invokeApi<{
            purchases: (CreatorPendingPurchase & { user?: { id: string; name: string; phone: string } | null })[];
          }>("manage-products", {
            action: "list_purchases",
            ...creatorCreds(),
          }),
        ]);
        products = productsRes.products ?? [];
        purchasesData = purchasesRes.purchases ?? [];
      } catch (err) {
        console.warn("Could not load real purchases for pending list, using demo data", err);
      }

      const realPending = purchasesData
        .filter(needsCreatorReview)
        .map((purchase) => ({
          ...purchase,
          product: products.find((p) => p.id === purchase.product_id) || purchase.product || { title: "Unknown" },
        }));

      if (realPending.length > 0) {
        const asel = getDemoAselPendingPurchase(products);
        return asel ? [asel, ...realPending] : realPending;
      }
      return getMockPendingPurchases(products);
    },
    enabled: !!creatorName,
    refetchInterval: 8000,
  });
}

interface CreatorPendingPaymentsProps {
  creatorName: string;
  /** "actions" — кнопки ✓/✗ (раздел «Пользователи»); "link" — только список, клик ведёт в «Пользователи». */
  mode?: "actions" | "link";
  onOpenUsers?: () => void;
  selectedProductId?: string;
  /** Requests to pay after a trial in the same pending list. */
  extra?: ReactNode;
  extraCount?: number;
}

export default function CreatorPendingPayments({
  creatorName,
  mode = "actions",
  onOpenUsers,
  selectedProductId,
  extra,
  extraCount = 0,
}: CreatorPendingPaymentsProps) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const { data: pendingPurchases = [], isLoading } = useCreatorPendingPurchases(creatorName);
  const [receiptView, setReceiptView] = useState<{ url: string; kind: "image" | "pdf"; name: string } | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(true);

  const displayedPurchases = useMemo(() => {
    if (!selectedProductId) return pendingPurchases;
    return pendingPurchases.filter((p) => p.product_id === selectedProductId);
  }, [pendingPurchases, selectedProductId]);

  useEffect(() => () => {
    if (receiptView) URL.revokeObjectURL(receiptView.url);
  }, [receiptView]);

  const openReceipt = async (submissionId: string, userName?: string) => {
    setLoadingReceipt(submissionId);
    try {
      const blob = await fetchCreatorReceiptBlob(submissionId);
      const mime = blob.type;
      setReceiptView({
        url: URL.createObjectURL(blob),
        kind: mime.includes("pdf") ? "pdf" : "image",
        name: `${t("buyerReceipt")}${userName ? ` - ${userName}` : ""}`,
      });
    } catch {
      toast.error(language === "ru" ? "Не удалось открыть чек" : "Чекті ашу мүмкін болмады");
    } finally {
      setLoadingReceipt(null);
    }
  };

  const downloadReceipt = () => {
    if (!receiptView) return;
    const a = document.createElement("a");
    a.href = receiptView.url;
    a.download = `${receiptView.name.replace(/\s+/g, "_")}.${receiptView.kind === "pdf" ? "pdf" : "jpg"}`;
    a.click();
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["creator-pending-purchases"] });
    queryClient.invalidateQueries({ queryKey: ["creator-pending-purchases-count"] });
    queryClient.invalidateQueries({ queryKey: ["creator-purchases"] });
  };

  const confirmPayment = useMutation({
    mutationFn: async (purchaseId: string) => {
      if (purchaseId.startsWith("demo-")) {
        setDemoDecision(purchaseId, "approved");
        return;
      }
      const data = await invokeApi<{ success?: boolean; error?: string }>("approve-purchase", {
        purchaseId,
        ...creatorCreds(),
        creatorName,
      });
      if (data && data.success === false) throw new Error(data.error || "Failed to approve");
    },
    onSuccess: () => {
      invalidate();
      toast.success(t("accessGranted"));
    },
    onError: () => toast.error(language === "ru" ? "Ошибка при подтверждении" : "Растау қатесі"),
  });

  const rejectPayment = useMutation({
    mutationFn: async (purchaseId: string) => {
      if (purchaseId.startsWith("demo-")) {
        setDemoDecision(purchaseId, "rejected");
        return;
      }
      await invokeApi("manage-products", {
        action: "update_purchase",
        ...creatorCreds(),
        purchaseId,
        updates: { status: "rejected" },
      });
    },
    onSuccess: () => {
      invalidate();
      toast.success(language === "ru" ? "Запрос отклонён" : "Сұраныс қабылданбады");
    },
    onError: () => toast.error(language === "ru" ? "Ошибка при отклонении" : "Қабылдамау қатесі"),
  });

  const displayedCount = displayedPurchases.length + extraCount;
  if ((isLoading && extraCount === 0) || displayedCount === 0) return null;

  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center justify-between w-full py-1 text-left transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-warning" />
          <h2 className="text-base font-semibold text-foreground">
            {t("pendingPayments")}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">{displayedCount} {t("total")}</span>
          <ChevronDown
            className={cn(
              "w-4 h-4 text-muted-foreground transition-transform duration-200",
              !isOpen && "-rotate-90",
            )}
          />
        </div>
      </button>

      {isOpen && (
        <>
          {mode === "link" && displayedPurchases.map((purchase, index) => (
            <Card
              key={purchase.id}
              role="button"
              tabIndex={0}
              onClick={onOpenUsers}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenUsers?.(); } }}
              className="border-warning/40 bg-warning/5 animate-fade-in cursor-pointer hover:bg-warning/10 transition-colors"
              style={{ animationDelay: `${index * 50}ms` }}
            >
              <CardContent className="p-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-warning/20 flex items-center justify-center flex-shrink-0">
                    <span className="text-sm font-bold text-warning">
                      {(purchase.user?.name || "?").charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-medium text-foreground truncate">
                      {purchase.user?.name || t("student")}
                    </h3>
                    <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground truncate">
                      {!selectedProductId && purchase.product?.title && (
                        <>
                          <span className="truncate">{purchase.product.title}</span>
                          <span className="shrink-0">·</span>
                        </>
                      )}
                      <span className="shrink-0 text-warning font-medium">{formatPriceTenge(Number(purchase.amount))}</span>
                      <span className="shrink-0">·</span>
                      {purchase.latest_submission?.id ? (
                        <span className="shrink-0 text-xs text-muted-foreground">{t("viewReceipt")}</span>
                      ) : (
                        <span className="text-xs text-destructive font-medium whitespace-nowrap">
                          {language === "ru" ? "Чек ещё не прикреплён" : "Чек әлі тіркелмеген"}
                        </span>
                      )}
                    </p>
                  </div>
                  <span className="text-xs text-primary inline-flex items-center gap-0.5 flex-shrink-0">
                    {t("users")}
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}

          {mode === "actions" && displayedPurchases.map((purchase, index) => (
            <Card
              key={purchase.id}
              className="animate-fade-in border-warning/40 bg-warning/5"
              style={{ animationDelay: `${index * 50}ms` }}
            >
              <CardContent className="p-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-warning/20 flex items-center justify-center flex-shrink-0">
                    <span className="text-sm font-bold text-warning">
                      {(purchase.user?.name || "?").charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-medium text-foreground truncate">
                      {purchase.user?.name || t("student")}
                    </h4>
                    <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground truncate">
                      {!selectedProductId && purchase.product?.title && (
                        <>
                          <span className="truncate">{purchase.product.title}</span>
                          <span className="shrink-0">·</span>
                        </>
                      )}
                      <span className="shrink-0 text-success font-medium">{formatPriceTenge(Number(purchase.amount))}</span>
                      <span className="shrink-0">·</span>
                      {purchase.latest_submission?.id ? (
                        <button
                          type="button"
                          disabled={loadingReceipt === purchase.latest_submission.id}
                          className="shrink-0 text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer truncate"
                          onClick={() => void openReceipt(purchase.latest_submission!.id, purchase.user?.name)}
                        >
                          {loadingReceipt === purchase.latest_submission.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : null}
                          <span>{t("viewReceipt")}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-destructive font-medium whitespace-nowrap">
                          {language === "ru" ? "Чек ещё не прикреплён" : "Чек әлі тіркелмеген"}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 w-8 p-0 min-h-0 border-border bg-background text-muted-foreground hover:bg-destructive hover:border-destructive hover:text-white transition-colors cursor-pointer"
                      title={t("rejectPayment")}
                      aria-label={t("rejectPayment")}
                      onClick={() => {
                        if (window.confirm(language === "ru" ? "Отклонить запрос на оплату?" : "Төлем сұранысын қабылдамайсыз ба?")) {
                          rejectPayment.mutate(purchase.id);
                        }
                      }}
                      disabled={confirmPayment.isPending || rejectPayment.isPending}
                    >
                      {rejectPayment.isPending && rejectPayment.variables === purchase.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <X className="w-3.5 h-3.5" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 w-8 p-0 min-h-0 border-border bg-background text-muted-foreground hover:bg-emerald-600 hover:border-emerald-600 hover:text-white transition-colors cursor-pointer"
                      title={t("confirmPayment")}
                      aria-label={t("confirmPayment")}
                      onClick={() => confirmPayment.mutate(purchase.id)}
                      disabled={confirmPayment.isPending || rejectPayment.isPending}
                    >
                      {confirmPayment.isPending && confirmPayment.variables === purchase.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          {extra}
        </>
      )}

      <MediaViewer
        align="center"
        isReceipt
        light
        items={receiptView ? [{ kind: receiptView.kind, url: receiptView.url, name: receiptView.name }] : []}
        index={receiptView ? 0 : null}
        onIndexChange={(i) => i === null && setReceiptView(null)}
        actions={
          <Button
            variant="outline"
            className="h-10 gap-2 rounded-full border-neutral-200 bg-transparent px-4 text-neutral-800 hover:bg-neutral-100"
            onClick={downloadReceipt}
          >
            <Download className="h-4 w-4" />
            {t("download")}
          </Button>
        }
      />
    </div>
  );
}
