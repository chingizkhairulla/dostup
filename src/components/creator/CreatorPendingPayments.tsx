import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock, Loader2, X, Check, ChevronRight, Download } from "lucide-react";
import { formatPriceTenge } from "@/lib/catalog";
import { useLanguage } from "@/contexts/LanguageContext";
import { creatorCreds, invokeApi, fetchCreatorReceiptBlob } from "@/lib/sessionApi";
import { needsCreatorReview } from "@/lib/paymentReview";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import MediaViewer from "@/components/media/MediaViewer";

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

const DEMO_DECISIONS_KEY = "dostup_demo_decisions";

function getDemoDecisions(): Record<string, "approved" | "rejected"> {
  try {
    const raw = sessionStorage.getItem(DEMO_DECISIONS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function setDemoDecision(purchaseId: string, decision: "approved" | "rejected") {
  try {
    const current = getDemoDecisions();
    current[purchaseId] = decision;
    sessionStorage.setItem(DEMO_DECISIONS_KEY, JSON.stringify(current));
  } catch {
    // ignore
  }
}

function getDemoAselPendingPurchase(products: { id: string; title: string }[]): CreatorPendingPurchase | null {
  const decisions = getDemoDecisions();
  if (decisions["demo-pending-asel"]) return null;
  const prod = products[0] || { id: "demo-p-1", title: "Курс по веб-разработке" };
  return {
    id: "demo-pending-asel",
    amount: 15000,
    status: "pending",
    created_at: new Date(Date.now() - 3600 * 1000).toISOString(),
    product_id: prod.id,
    product: prod,
    user: { id: "demo-user-asel", name: "Асель Жумабаева", phone: "+7 701 345 67 89" },
    latest_submission: {
      id: "demo-submission-asel",
      verification_status: "manual_review",
    },
  };
}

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
      } catch {
        // fallback to demo pending purchase if API is unavailable
      }

      const realPending = purchasesData
        .filter(needsCreatorReview)
        .map((purchase) => ({
          ...purchase,
          product: products.find((p) => p.id === purchase.product_id) || purchase.product || { title: "Unknown" },
        }));

      const demoAsel = getDemoAselPendingPurchase(products);
      return demoAsel ? [demoAsel, ...realPending] : realPending;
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
}

export default function CreatorPendingPayments({ creatorName, mode = "actions", onOpenUsers }: CreatorPendingPaymentsProps) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const { data: pendingPurchases = [], isLoading } = useCreatorPendingPurchases(creatorName);
  const [receiptView, setReceiptView] = useState<{ url: string; kind: "image" | "pdf"; name: string } | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState<string | null>(null);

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

  if (isLoading || pendingPurchases.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Clock className="w-5 h-5 text-warning" />
        <h2 className="text-base font-semibold text-foreground">
          {t("pendingPayments")} ({pendingPurchases.length})
        </h2>
      </div>

      {mode === "link" && pendingPurchases.map((purchase, index) => (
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
                <p className="mt-0.5 flex min-w-0 text-xs text-muted-foreground">
                  <span className="truncate">{purchase.product?.title}</span>
                  <span className="shrink-0">&nbsp;·&nbsp;</span>
                  <span className="shrink-0 text-warning">{formatPriceTenge(Number(purchase.amount))}</span>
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

      {mode === "actions" && pendingPurchases.map((purchase, index) => (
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
                  <span className="truncate">{purchase.product?.title}</span>
                  <span className="shrink-0">·</span>
                  <span className="shrink-0 text-success">{formatPriceTenge(Number(purchase.amount))}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {purchase.latest_submission?.id ? (
                  <button
                    type="button"
                    disabled={loadingReceipt === purchase.latest_submission.id}
                    className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 hover:underline disabled:opacity-50 cursor-pointer"
                    onClick={() => void openReceipt(purchase.latest_submission!.id, purchase.user?.name)}
                  >
                    {loadingReceipt === purchase.latest_submission.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : null}
                    <span>{t("viewReceipt")}</span>
                  </button>
                ) : (
                  <span className="text-xs text-muted-foreground whitespace-nowrap hidden sm:inline">
                    {language === "ru" ? "Чек ещё не прикреплён" : "Чек әлі тіркелмеген"}
                  </span>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 w-8 p-0 text-destructive border-destructive/40 hover:bg-destructive hover:text-destructive-foreground min-h-0"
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
                  className="h-8 w-8 p-0 min-h-0"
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

      <MediaViewer
        align="center"
        items={receiptView ? [{ kind: receiptView.kind, url: receiptView.url, name: receiptView.name }] : []}
        index={receiptView ? 0 : null}
        onIndexChange={(i) => i === null && setReceiptView(null)}
        actions={
          <Button
            variant="outline"
            className="h-10 gap-2 rounded-full border-white/20 bg-transparent px-4 text-white hover:bg-white/10 hover:text-white"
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
