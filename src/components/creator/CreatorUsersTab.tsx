import { useMemo, useState } from "react";
import BuyerName from "@/components/creator/BuyerName";
import { buyerInitial } from "@/lib/nickname";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import EmptyState from "@/components/ui/empty-state";
import { Check, ChevronDown, ChevronRight, Layers, Loader2, Search, UserX, Users, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatPriceTenge } from "@/lib/catalog";
import { creatorCreds, invokeApi } from "@/lib/sessionApi";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import CreatorPendingPayments from "./CreatorPendingPayments";
import { PendingApplicationCards, useApplications, WaitlistSection } from "./CreatorApplications";
import ProductSwitcher from "./ProductSwitcher";
import BuyerDetailsDialog, { type BuyerPurchase } from "./BuyerDetailsDialog";
import { BUYER_PERIODS, periodStart, accessUrgency, getGrantedAccessPeriod, type BuyerPeriod } from "./buyerAccess";
import { useCreatorProducts } from "@/hooks/useProducts";
import SectionHeader from "@/components/layout/SectionHeader";
import { useSelectedCreatorProduct } from "@/hooks/useSelectedCreatorProduct";
import { cn } from "@/lib/utils";

type PurchaseWithUser = BuyerPurchase & {
  latest_submission?: {
    id: string;
    verification_status: string;
  } | null;
};

interface Teacher {
  id: string;
  name: string;
}

interface CreatorUsersTabProps {
  creatorName: string;
}

const isDeletedBuyer = (purchase: { buyer_deleted?: boolean; buyer_deleted_at?: string | null }) =>
  Boolean(purchase.buyer_deleted || purchase.buyer_deleted_at);

/**
 * "Buyers": who paid for which product, filtered by product (or all of them) and by when they
 * bought. A buyer's card holds their access period, payment date, status and receipts.
 */
const CreatorUsersTab = ({ creatorName }: CreatorUsersTabProps) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [allProducts, setAllProducts] = useState(() => new URLSearchParams(window.location.search).get("products") === "all");
  const [period, setPeriod] = useState<BuyerPeriod>("month");
  const [activeOpen, setActiveOpen] = useState(true);
  const [inactiveOpen, setInactiveOpen] = useState(true);
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const { data: creatorProducts = [] } = useCreatorProducts();
  // Opens on the product picked in the other sections.
  const [selectedProductId, setSelectedProductId] = useSelectedCreatorProduct(creatorProducts);
  const showAll = allProducts && creatorProducts.length >= 2;

  const { data: purchases = [], isLoading } = useQuery({
    queryKey: ["creator-purchases", creatorName],
    queryFn: async () => {
      if (!creatorName) return [];

      const [productsRes, purchasesRes] = await Promise.all([
        invokeApi<{ products: { id: string; title: string }[] }>("manage-products", {
          action: "list",
          ...creatorCreds(),
        }),
        invokeApi<{ purchases: {
          id: string;
          status: string;
          amount: number;
          created_at: string;
          product_id: string;
          simple_user_id: string;
          assigned_teacher_id: string | null;
          can_choose_teacher: boolean | null;
          is_trial?: boolean | null;
          trial_ends_at?: string | null;
          access_expires_at?: string | null;
          buyer_deleted?: boolean;
          buyer_deleted_at?: string | null;
          user: { id: string; name: string; first_name?: string | null; last_name?: string | null; phone: string; nickname?: string | null } | null;
          latest_submission?: { id: string; verification_status: string } | null;
          receipts?: BuyerPurchase["receipts"];
          subscription?: BuyerPurchase["subscription"];
        }[] }>("manage-products", {
          action: "list_purchases",
          ...creatorCreds(),
        }),
      ]);

      const products = productsRes.products ?? [];
      const purchasesData = purchasesRes.purchases ?? [];

      const realPaid = purchasesData
        .filter((p) => p.status === "completed" || p.status === "revoked")
        .map(purchase => ({
          ...purchase,
          simple_user: purchase.user || { id: "", name: "", phone: "" },
          product: products.find(p => p.id === purchase.product_id) || { title: "Unknown" },
          receipts: purchase.receipts ?? [],
          subscription: purchase.subscription ?? null,
        })) as PurchaseWithUser[];

      return realPaid;
    },
    enabled: !!creatorName,
    // A new trial or purchase, or a decision made on another device, shows up without reloading the page.
    refetchInterval: 8000,
  });

  // Получить учителей для продуктов автора
  const { data: teachersMap = {} } = useQuery({
    queryKey: ["creator-product-teachers", creatorName],
    queryFn: async () => {
      if (!creatorName) return {};

      const [productsRes, teachersRes] = await Promise.all([
        invokeApi<{ products: { id: string }[] }>("manage-products", {
          action: "list",
          ...creatorCreds(),
        }),
        invokeApi<{ teachers: { product_id: string; teacher_name: string }[] }>("manage-products", {
          action: "list_creator_teachers",
          ...creatorCreds(),
        }),
      ]);

      const products = productsRes.products ?? [];
      const productTeachers = teachersRes.teachers ?? [];
      if (!products.length || !productTeachers.length) return {};

      const productIds = products.map(p => p.id);
      const schedulesRes = await invokeApi<{ schedules: { teacher_id: string | null }[] }>("manage-schedules", {
        action: "list_schedules",
        ...creatorCreds(),
        productIds,
      });
      const teacherIds = [...new Set((schedulesRes.schedules ?? []).map((s) => s.teacher_id).filter(Boolean))] as string[];
      const { users: teacherUsers } = teacherIds.length
        ? await invokeApi<{ users: { id: string; name: string }[] }>("manage-products", {
            action: "list_users_by_ids",
            ...creatorCreds(),
            ids: teacherIds,
          })
        : { users: [] as { id: string; name: string }[] };

      const map: Record<string, Teacher[]> = {};
      productTeachers.forEach(pt => {
        if (!map[pt.product_id]) map[pt.product_id] = [];
        const teacher = teacherUsers?.find(t => t.name === pt.teacher_name);
        if (teacher && !map[pt.product_id].some(t => t.id === teacher.id)) {
          map[pt.product_id].push(teacher);
        }
      });

      return map;
    },
    enabled: !!creatorName,
  });

  const setAccess = async (purchaseId: string, mode: "forever" | "until" | "revoke", until?: Date) => {
    await invokeApi("manage-products", {
      action: "set_purchase_access",
      ...creatorCreds(),
      purchaseId,
      mode,
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["creator-purchases"] }),
      queryClient.invalidateQueries({ queryKey: ["creator-pending-purchases"] }),
    ]);
  };

  // Мутация для изменения назначенного учителя
  const updateTeacherAssignment = useMutation({
    mutationFn: async ({ purchaseId, teacherId, canChoose }: { purchaseId: string; teacherId: string | null; canChoose: boolean }) => {
      await invokeApi("manage-products", {
        action: "update_purchase",
        ...creatorCreds(),
        purchaseId,
        updates: {
          assigned_teacher_id: teacherId,
          can_choose_teacher: canChoose,
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["creator-purchases"] });
      toast.success(language === "ru" ? "Расписание изменено" : "Кесте өзгертілді");
    },
    onError: () => {
      toast.error(language === "ru" ? "Ошибка при изменении" : "Өзгерту қатесі");
    },
  });

  // Обработчик выбора учителя
  const handleTeacherChange = (purchaseId: string, value: string) => {
    if (value === "author") {
      updateTeacherAssignment.mutate({ purchaseId, teacherId: null, canChoose: false });
    } else if (value === "choose") {
      updateTeacherAssignment.mutate({ purchaseId, teacherId: null, canChoose: true });
    } else {
      updateTeacherAssignment.mutate({ purchaseId, teacherId: value, canChoose: false });
    }
  };

  // Получить текущее значение для Select
  const getCurrentValue = (purchase: PurchaseWithUser) => {
    if (purchase.can_choose_teacher) return "choose";
    const teachers = teachersMap[purchase.product_id] || [];
    if (!purchase.assigned_teacher_id || !teachers.some(t => t.id === purchase.assigned_teacher_id)) return "author";
    return purchase.assigned_teacher_id;
  };

  // Requests after a trial ("Ожидающие") and the waiting list.
  const { data: applications = [] } = useApplications(!!creatorName);

  // Paid buyers, plus those whose access the seller closed (so it can be opened again).
  const filtered = useMemo(() => {
    const from = periodStart(period);
    const q = searchQuery.trim().toLowerCase();
    // Someone who asked to pay after a trial is listed under "Ожидающие" / "Лист ожидания" instead.
    const applied = new Set(applications.map((a) => `${a.product_id}:${a.buyer_profile_id}`));
    return purchases.filter((p) => {
      if (p.status !== "completed" && p.status !== "revoked") return false;
      const buyerId = (p as { buyer_profile_id?: string | null; simple_user_id?: string }).buyer_profile_id ?? (p as { simple_user_id?: string }).simple_user_id;
      if (p.is_trial && applied.has(`${p.product_id}:${buyerId}`)) return false;
      if (!showAll && p.product_id !== selectedProductId) return false;
      if (from && new Date(p.created_at) < from) return false;
      if (!q) return true;
      const qNick = q.replace(/^@+/, "");
      const nick = (p.simple_user.nickname || "").toLowerCase();
      return p.simple_user.name.toLowerCase().includes(q)
        || p.simple_user.phone.includes(q)
        || (qNick.length > 0 && nick.includes(qNick));
    });
  }, [purchases, period, searchQuery, showAll, selectedProductId, applications]);

  const { activePurchases, inactivePurchases } = useMemo(() => {
    const active: PurchaseWithUser[] = [];
    const inactive: PurchaseWithUser[] = [];
    for (const p of filtered) {
      const { urgency } = accessUrgency(p);
      if (isDeletedBuyer(p) || p.status === "revoked" || urgency === "closed" || urgency === "expired") {
        inactive.push(p);
      } else {
        active.push(p);
      }
    }
    return { activePurchases: active, inactivePurchases: inactive };
  }, [filtered]);

  const opened = purchases.find((p) => p.id === openId) ?? null;

  // Requests after a trial ("Ожидающие") and the waiting list, for the product on screen.
  const shownApplications = applications.filter((a) => showAll || a.product_id === selectedProductId);
  const pendingApplications = shownApplications.filter((a) => a.status === "pending");
  const waitlist = shownApplications.filter((a) => a.status !== "pending");
  const productTitle = showAll
    ? (id: string) => creatorProducts.find((p) => p.id === id)?.title
    : undefined;
  const selectedProduct = creatorProducts.find((p) => p.id === selectedProductId) as
    | { id: string; trial_mode?: string | null; waitlist_auto_open?: boolean; waitlist_pay_days?: number }
    | undefined;
  const waitlistSettingsProduct = !showAll && selectedProduct?.trial_mode === "period" ? selectedProduct : null;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  const renderBuyerCard = (purchase: PurchaseWithUser, index: number) => {
    const deleted = isDeletedBuyer(purchase);
    const grantedPeriod = deleted ? t("buyerProfileDeleted") : getGrantedAccessPeriod(purchase, language);
    const { urgency } = accessUrgency(purchase);
    const isClosedOrExpired = !deleted && (purchase.status === "revoked" || urgency === "closed" || urgency === "expired");

    return (
      <Card
        key={purchase.id}
        role="button"
        tabIndex={0}
        className="animate-fade-in cursor-pointer transition-colors hover:bg-muted/40 focus-ring"
        style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}
        onClick={() => setOpenId(purchase.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpenId(purchase.id);
          }
        }}
      >
        <CardContent className="p-3">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0",
                deleted ? "bg-muted" : "bg-success/10",
              )}
            >
              <span className={cn("text-sm font-bold", deleted ? "text-muted-foreground" : "text-success")}>
                {buyerInitial(purchase.simple_user.name, purchase.simple_user.nickname)}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-medium text-foreground">
                <BuyerName short name={purchase.simple_user.name} nickname={purchase.simple_user.nickname} />
              </h4>
              <p className="mt-0.5 flex min-w-0 text-xs text-muted-foreground">
                {showAll && (
                  <>
                    <span className="truncate">{purchase.product.title}</span>
                    <span className="shrink-0">&nbsp;·&nbsp;</span>
                  </>
                )}
                <span className="shrink-0 text-success">{formatPriceTenge(Number(purchase.amount))}</span>
              </p>
            </div>
            {/* Granted access period shown next to the arrow */}
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={cn(
                  "text-xs font-medium",
                  deleted ? "text-muted-foreground" : isClosedOrExpired ? "text-destructive font-semibold" : "text-muted-foreground",
                )}
              >
                {grantedPeriod}
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      <SectionHeader title={t("users")} />

      {creatorProducts.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 w-full">
            <div className="flex-1 min-w-0 sm:flex-initial">
              <ProductSwitcher
                products={creatorProducts.map((p) => ({ id: p.id, title: p.title }))}
                selectedId={selectedProductId}
                onChange={(id) => {
                  setSelectedProductId(id);
                  setAllProducts(false);
                }}
                inactive={showAll}
                active={!showAll}
                className="w-full sm:w-auto h-9 min-h-0 text-xs sm:text-sm md:h-10 md:min-h-10 md:text-sm rounded-lg"
              />
            </div>
            {creatorProducts.length >= 2 && (
              <button
                type="button"
                onClick={() => setAllProducts((v) => !v)}
                aria-pressed={showAll}
                className={cn(
                  "group shrink-0 inline-flex items-center justify-center gap-2 rounded-lg border px-3 text-xs sm:text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] h-9 min-h-0 md:h-10 md:min-h-10 cursor-pointer",
                  showAll
                    ? "border-primary/30 bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary font-semibold"
                    : "border-input bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Layers className={cn("w-4 h-4 shrink-0 transition-colors", showAll ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
                <span>{t("buyersAllProducts")}</span>
              </button>
            )}
          </div>

          {/* When they bought: this month by default. */}
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label={t("buyersPeriod")}>
            {BUYER_PERIODS.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={period === key}
                onClick={() => setPeriod(key)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
                  period === key
                    ? "border-primary/30 bg-primary/15 text-primary font-semibold"
                    : "border-input bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {t(`buyersPeriod_${key}` as "buyersPeriod_month")}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground pointer-events-none" />
        <Input
          placeholder={t("searchUsers")}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10 h-12"
        />
      </div>

      <CreatorPendingPayments
        creatorName={creatorName}
        selectedProductId={showAll ? undefined : selectedProductId}
        extraCount={pendingApplications.length}
        extra={<PendingApplicationCards applications={pendingApplications} productTitle={productTitle} />}
      />

      {/* List "Активные" */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setActiveOpen((v) => !v)}
          className="flex items-center justify-between w-full py-1 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-500 shrink-0" strokeWidth={2.5} />
            <h3 className="text-base font-semibold text-foreground">{t("paidUsers")}</h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{activePurchases.length} {t("total")}</span>
            <ChevronDown className={cn("w-4 h-4 text-muted-foreground transition-transform duration-200", !activeOpen && "-rotate-90")} />
          </div>
        </button>

        {activeOpen && (
          <>
            {activePurchases.length === 0 ? (
              <EmptyState icon={Users} title={t("noPaidUsers")} className="py-6" />
            ) : (
              activePurchases.map((purchase, index) => renderBuyerCard(purchase, index))
            )}
          </>
        )}
      </div>

      {/* Between "Активные" and "Неактивные". */}
      <WaitlistSection applications={waitlist} productTitle={productTitle} settingsProduct={waitlistSettingsProduct} />

      {/* List "Неактивные" */}
      <div className="space-y-3 pt-2">
        <button
          type="button"
          onClick={() => setInactiveOpen((v) => !v)}
          className="flex items-center justify-between w-full py-1 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <X className="w-4 h-4 text-destructive shrink-0" strokeWidth={2.5} />
            <h3 className="text-base font-semibold text-foreground">{t("inactiveUsers")}</h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{inactivePurchases.length} {t("total")}</span>
            <ChevronDown className={cn("w-4 h-4 text-muted-foreground transition-transform duration-200", !inactiveOpen && "-rotate-90")} />
          </div>
        </button>

        {inactiveOpen && (
          <>
            {inactivePurchases.length === 0 ? (
              <EmptyState icon={UserX} title={t("noInactiveUsers")} className="py-6" />
            ) : (
              inactivePurchases.map((purchase, index) => renderBuyerCard(purchase, index))
            )}
          </>
        )}
      </div>


      <BuyerDetailsDialog
        purchase={opened}
        onOpenChange={(open) => !open && setOpenId(null)}
        onSetAccess={setAccess}
        teachers={opened ? teachersMap[opened.product_id] || [] : []}
        teacherValue={opened ? getCurrentValue(opened) : "author"}
        onTeacherChange={(value) => opened && handleTeacherChange(opened.id, value)}
      />
    </div>
  );
};

export default CreatorUsersTab;
