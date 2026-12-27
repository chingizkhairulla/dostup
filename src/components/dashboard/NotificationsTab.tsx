import { Link } from "react-router-dom";
import { usePriceNotifications } from "@/hooks/usePriceNotifications";
import { marketplaceText } from "@/lib/marketplaceText";
import { formatPriceTenge } from "@/lib/catalog";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Calendar, Clock, CheckCircle, Unlock, XCircle, ArrowRightLeft, CreditCard } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { studentCreds, invokeApi } from "@/lib/sessionApi";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimezone } from "@/contexts/TimezoneContext";
import { useSimplePurchases, useSimpleSubscriptions } from "@/hooks/useSimplePurchases";
import { buildPaymentReminders, type PaymentReminderItem } from "@/lib/paymentReminders";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import { AppNotificationCard, useAppNotifications, type AppNotification } from "@/components/notifications/AppNotificationsList";
import LessonMovedNotice, { type LessonMovedRecord } from "@/components/schedule/LessonMovedNotice";

interface BookingCancellation {
  id: string;
  booking_id: string;
  product_title: string;
  schedule_title: string | null;
  slot_date: string;
  slot_time: string;
  cancelled_at: string;
  cancelled_by: string;
  cancellation_reasons: string[] | null;
  cancellation_comment: string | null;
}

interface ConfirmedPurchase {
  id: string;
  product_id: string;
  confirmed_at: string;
  product_title: string;
  is_trial: boolean;
  trial_lesson: boolean;
}

interface MaterialUnlock {
  id: string;
  material_title: string;
  product_title: string;
  product_id: string;
  unlocked_at: string;
}

interface RejectedReschedule {
  id: string;
  product_title: string;
  old_date: string;
  old_time: string;
  new_date: string;
  new_time: string;
  response_comment: string | null;
  responded_at: string;
}

interface IncomingReschedule {
  id: string;
  product_title: string;
  old_date: string;
  old_time: string;
  new_date: string;
  new_time: string;
  comment: string | null;
  reasons: string[] | null;
  requested_by: string;
  created_at: string;
}

interface NotificationsTabProps {
  lastViewedAt?: Date | null;
  purchasedProductIds?: string[];
  onOpenPurchases?: () => void;
}

const NotificationsTab = ({ lastViewedAt, purchasedProductIds = [], onOpenPurchases }: NotificationsTabProps) => {
  const { t, language } = useLanguage();
  // Slots are stored in the platform time zone; people see them in their own.
  const { convertSlotToUser: slotAt } = useTimezone();
  const { user } = useSimpleAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: priceNotifications = [], isLoading: loadingPrices } = usePriceNotifications(user?.id);
  const priceCopy = marketplaceText(language);

  const { data: subscriptions = [] } = useSimpleSubscriptions();
  const { data: myPurchases = [] } = useSimplePurchases();
  const { data: pendingProductIds = [] } = useQuery({
    queryKey: ["student-pending-product-ids", user?.id],
    queryFn: async () => {
      if (!user?.id) return [] as string[];
      const data = await invokeApi<{ purchases: { product_id: string }[] }>("checkout", {
        action: "list_my_purchases",
        ...studentCreds(),
        status: "pending",
      });
      return [...new Set((data.purchases ?? []).map((p) => p.product_id))];
    },
    enabled: !!user?.id,
  });
  const paymentReminders = buildPaymentReminders(subscriptions, myPurchases, pendingProductIds);

  // Получить отменённые записи
  const { data: cancellations = [], isLoading: loadingCancellations } = useQuery({
    queryKey: ["student-cancellations", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const data = await invokeApi<{ cancellations: BookingCancellation[] }>("manage-bookings", {
        action: "list_cancellations",
        ...studentCreds(),
      });
      return (data.cancellations ?? [])
        .filter((c) => c.cancelled_by === "creator" || c.cancelled_by === "teacher")
        .sort((a, b) => new Date(b.cancelled_at).getTime() - new Date(a.cancelled_at).getTime())
        .slice(0, 50);
    },
    enabled: !!user?.id,
  });

  // Получить подтверждённые покупки
  const { data: confirmedPurchases = [], isLoading: loadingPurchases } = useQuery({
    queryKey: ["student-confirmed-purchases", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const data = await invokeApi<{ purchases: {
        id: string;
        product_id: string;
        created_at?: string;
        confirmed_at?: string | null;
        is_trial?: boolean | null;
        trial_lesson?: boolean;
        product?: { title?: string } | null;
      }[] }>("checkout", {
        action: "list_my_purchases",
        ...studentCreds(),
        status: "completed",
      });
      return (data.purchases ?? [])
        .map((p) => ({
          id: p.id,
          product_id: p.product_id,
          confirmed_at: p.confirmed_at || p.created_at || "",
          product_title: p.product?.title || "",
          is_trial: Boolean(p.is_trial),
          trial_lesson: Boolean(p.trial_lesson),
        }))
        .filter((p) => !!p.confirmed_at)
        .sort((a, b) => new Date(b.confirmed_at).getTime() - new Date(a.confirmed_at).getTime())
        .slice(0, 50) as ConfirmedPurchase[];
    },
    enabled: !!user?.id,
  });

  // Получить разблокированные материалы
  const { data: materialUnlocks = [], isLoading: loadingUnlocks } = useQuery({
    queryKey: ["student-material-unlocks", purchasedProductIds],
    queryFn: async () => {
      if (purchasedProductIds.length === 0) return [];
      const data = await invokeApi<{ unlocks: MaterialUnlock[] }>("manage-materials", {
        action: "list_unlocks",
        ...studentCreds(),
      });
      return (data.unlocks ?? [])
        .filter((u) => !u.product_id || purchasedProductIds.includes(u.product_id))
        .sort((a, b) => new Date(b.unlocked_at).getTime() - new Date(a.unlocked_at).getTime())
        .slice(0, 50);
    },
    enabled: purchasedProductIds.length > 0,
  });

  // Получить отклонённые запросы на перенос
  const { data: rejectedReschedules = [], isLoading: loadingRejected } = useQuery({
    queryKey: ["student-rejected-reschedules", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const data = await invokeApi<{ requests: RejectedReschedule[] }>("manage-bookings", {
        action: "list_reschedule_requests",
        ...studentCreds(),
        status: "rejected",
      });
      return (data.requests ?? [])
        .sort((a, b) => new Date(b.responded_at).getTime() - new Date(a.responded_at).getTime())
        .slice(0, 50);
    },
    enabled: !!user?.id,
  });

  // Получить входящие запросы на перенос от автора/учителя
  const { data: incomingReschedules = [], isLoading: loadingIncoming } = useQuery({
    queryKey: ["student-incoming-reschedules", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const data = await invokeApi<{ requests: IncomingReschedule[] }>("manage-bookings", {
        action: "list_reschedule_requests",
        ...studentCreds(),
        status: "pending",
      });
      return (data.requests ?? [])
        .filter((r) => r.requested_by !== "student")
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 50);
    },
    enabled: !!user?.id,
  });

  // Уроки, которые перенёс учитель или автор
  const { data: movedLessons = [], isLoading: loadingMoved } = useQuery({
    queryKey: ["student-moved-lessons", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const data = await invokeApi<{ reschedules: LessonMovedRecord[] }>("manage-bookings", {
        action: "list_reschedules",
        ...studentCreds(),
      });
      return (data.reschedules ?? []).filter((r) => r.rescheduled_by !== "student").slice(0, 50);
    },
    enabled: !!user?.id,
  });

  // Realtime для обновления
  useEffect(() => {
    if (!user?.id) return;

    const channel = supabase
      .channel("student-notifications-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "booking_cancellations" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["student-cancellations"] });
          queryClient.invalidateQueries({ queryKey: ["student-cancellations-count"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "simple_purchases" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["student-confirmed-purchases"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "material_unlocks" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["student-material-unlocks"] });
          queryClient.invalidateQueries({ queryKey: ["student-material-unlocks-count"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "booking_reschedules" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["student-moved-lessons"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "reschedule_requests" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["student-rejected-reschedules"] });
          queryClient.invalidateQueries({ queryKey: ["student-rejected-reschedules-count"] });
          queryClient.invalidateQueries({ queryKey: ["student-incoming-reschedules"] });
          queryClient.invalidateQueries({ queryKey: ["student-incoming-reschedules-count"] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, queryClient]);

  const isNew = (dateStr: string) => {
    if (!lastViewedAt) {
      const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      return new Date(dateStr) > dayAgo;
    }
    return new Date(dateStr) > lastViewedAt;
  };

  const locale = { en: enUS, kk, ru }[language];

  const { data: appNotifications = [] } = useAppNotifications("buyer", !!user);

  const isLoading = loadingPrices || loadingCancellations || loadingPurchases || loadingUnlocks ||
    loadingRejected || loadingIncoming || loadingMoved;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  // Merge all notifications into a single timeline
  type NotificationItem = 
    | { type: "price_change"; date: string; data: (typeof priceNotifications)[number] }
    | { type: "cancellation"; date: string; data: BookingCancellation }
    | { type: "purchase_confirmed"; date: string; data: ConfirmedPurchase }
    | { type: "material_unlock"; date: string; data: MaterialUnlock }
    | { type: "reschedule_rejected"; date: string; data: RejectedReschedule }
    | { type: "incoming_reschedule"; date: string; data: IncomingReschedule }
    | { type: "app"; date: string; data: AppNotification }
    | { type: "lesson_moved"; date: string; data: LessonMovedRecord }
    | { type: "payment_reminder"; date: string; data: PaymentReminderItem };

  const allNotifications: NotificationItem[] = [
    ...priceNotifications.map(n => ({ type: "price_change" as const, date: n.created_at, data: n })),
    ...cancellations.map(c => ({ type: "cancellation" as const, date: c.cancelled_at, data: c })),
    ...confirmedPurchases.map(p => ({ type: "purchase_confirmed" as const, date: p.confirmed_at, data: p })),
    ...materialUnlocks.map(u => ({ type: "material_unlock" as const, date: u.unlocked_at, data: u })),
    ...rejectedReschedules.map(r => ({ type: "reschedule_rejected" as const, date: r.responded_at, data: r })),
    ...incomingReschedules.map(r => ({ type: "incoming_reschedule" as const, date: r.created_at, data: r })),
    ...appNotifications.map(n => ({ type: "app" as const, date: n.created_at, data: n })),
    ...movedLessons.map(r => ({ type: "lesson_moved" as const, date: r.created_at, data: r })),
    ...paymentReminders.map(r => ({ type: "payment_reminder" as const, date: r.triggerDate, data: r })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const handleOpenPurchases = () => {
    if (onOpenPurchases) {
      onOpenPurchases();
    } else {
      navigate("/dashboard");
    }
  };

  const hasNotifications = allNotifications.length > 0;

  return (
    <div className="space-y-4">
      {!hasNotifications ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Bell className="w-12 h-12 mx-auto text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground">{t("noStudentNotifications")}</p>
            <p className="text-sm text-muted-foreground/70 mt-1">
              {t("studentNotificationsWillAppear")}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {allNotifications.map((item) => {
            if (item.type === "price_change") {
              const notice = item.data;
              return (
                <Card key={notice.id}>
                  <CardContent className="flex items-start gap-3 p-4">
                    <Bell className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-medium">{priceCopy.priceChange}</p>
                      <Link className="block break-words text-sm text-primary hover:underline"
                        to={`/checkout/${encodeURIComponent(notice.product_id)}`}>
                        {notice.product_title}
                      </Link>
                      <p className="text-sm text-muted-foreground">{priceCopy.renewalNotice(formatPriceTenge(notice.price))}</p>
                      <p className="text-xs text-muted-foreground">{format(new Date(notice.created_at), "d MMM, HH:mm", { locale })}</p>
                    </div>
                    {isNew(notice.created_at) && <Badge>{t("new")}</Badge>}
                  </CardContent>
                </Card>
              );
            }
            if (item.type === "app") return <AppNotificationCard key={`app-${item.data.id}`} item={item.data} />;
            if (item.type === "payment_reminder") {
              const reminder = item.data as PaymentReminderItem;
              const dueText =
                reminder.daysLeft === 0
                  ? language === "ru"
                    ? "Последний день оплаты"
                    : "Төлемнің соңғы күні"
                  : reminder.daysLeft === 1
                    ? language === "ru"
                      ? "Доступ закроется завтра"
                      : "Қолжетімділік ертең жабылады"
                    : language === "ru"
                      ? `Доступ закроется через ${reminder.daysLeft} дн.`
                      : `Қолжетімділік ${reminder.daysLeft} күннен кейін жабылады`;
              return (
                <Card
                  key={`payment-${reminder.id}`}
                  role="button"
                  tabIndex={0}
                  onClick={handleOpenPurchases}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleOpenPurchases();
                    }
                  }}
                  className="relative overflow-hidden cursor-pointer transition-colors hover:bg-muted/40"
                >
                  {isNew(reminder.triggerDate) && (
                    <div className="absolute top-0 right-0">
                      <Badge className="rounded-none rounded-bl-lg bg-primary text-primary-foreground text-xs px-2 py-1">
                        {t("new")}
                      </Badge>
                    </div>
                  )}
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-full bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center flex-shrink-0">
                        <CreditCard className="w-5 h-5 text-orange-600 dark:text-orange-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-medium text-foreground">
                          {language === "ru"
                            ? "Скоро оплата! Вы можете оплатить в разделе «Покупки»"
                            : "Төлем уақыты жақындады! «Сатып алулар» бөлімінде төлей аласыз"}
                        </p>
                        {reminder.productTitle && (
                          <p className="text-sm text-muted-foreground mt-1">
                            {reminder.productTitle} • {dueText}
                          </p>
                        )}
                        <div className="flex items-center gap-3 mt-2 text-sm text-muted-foreground">
                          <span>
                            {formatDistanceToNow(new Date(reminder.triggerDate), {
                              addSuffix: true,
                              locale,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            }

            if (item.type === "material_unlock") {
              const unlock = item.data as MaterialUnlock;
              return (
                <Card key={`unlock-${unlock.id}`} className="relative overflow-hidden">
                  {isNew(unlock.unlocked_at) && (
                    <div className="absolute top-0 right-0">
                      <Badge className="rounded-none rounded-bl-lg bg-primary text-primary-foreground text-xs px-2 py-1">
                        {t("new")}
                      </Badge>
                    </div>
                  )}
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
                        <Unlock className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-medium text-foreground">
                          {language === "ru" ? "Материал доступен" : "Материал қолжетімді"}
                        </p>
                        <p className="text-sm text-muted-foreground mt-1">
                          {unlock.material_title} • {unlock.product_title}
                        </p>
                        <div className="flex items-center gap-3 mt-2 text-sm text-muted-foreground">
                          <span>
                            {formatDistanceToNow(new Date(unlock.unlocked_at), {
                              addSuffix: true,
                              locale,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            }

            if (item.type === "purchase_confirmed") {
              const purchase = item.data as ConfirmedPurchase;
              return (
                <Card key={`purchase-${purchase.id}`} className="relative overflow-hidden">
                  {isNew(purchase.confirmed_at) && (
                    <div className="absolute top-0 right-0">
                      <Badge className="rounded-none rounded-bl-lg bg-primary text-primary-foreground text-xs px-2 py-1">
                        {t("new")}
                      </Badge>
                    </div>
                  )}
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center flex-shrink-0">
                        <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-medium text-foreground">
                          {!purchase.is_trial
                            ? t("notifPaymentConfirmed")
                            : purchase.trial_lesson
                              ? t("notifTrialLessonBooked")
                              : t("notifTrialPeriodOpened")}
                        </p>
                        <p className="text-sm text-muted-foreground mt-1">
                          {purchase.product_title}
                        </p>
                        <div className="flex items-center gap-3 mt-2 text-sm text-muted-foreground">
                          <span>
                            {formatDistanceToNow(new Date(purchase.confirmed_at), {
                              addSuffix: true,
                              locale,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            }

            if (item.type === "reschedule_rejected") {
              const rejection = item.data as RejectedReschedule;
              return (
                <Card key={`reject-${rejection.id}`} className="relative overflow-hidden">
                  {isNew(rejection.responded_at) && (
                    <div className="absolute top-0 right-0">
                      <Badge className="rounded-none rounded-bl-lg bg-primary text-primary-foreground text-xs px-2 py-1">
                        {t("new")}
                      </Badge>
                    </div>
                  )}
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center flex-shrink-0">
                        <XCircle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-medium text-foreground">
                          {language === "ru" ? "Перенос отклонён" : "Ауыстыру қабылданбады"}
                        </p>
                        <p className="text-sm text-muted-foreground mt-1">
                          {rejection.product_title}
                        </p>
                        <div className="flex items-center gap-2 text-xs mt-1">
                          <span className="font-medium text-orange-500">{slotAt(rejection.old_date, rejection.old_time).time}</span>
                          <span className="text-muted-foreground">→</span>
                          <span className="font-medium text-orange-500">{slotAt(rejection.new_date, rejection.new_time).time}</span>
                        </div>
                        {rejection.response_comment && (
                          <div className="mt-2 p-2 bg-amber-50 dark:bg-amber-900/20 rounded-md">
                            <p className="text-sm text-muted-foreground italic">
                              "{rejection.response_comment}"
                            </p>
                          </div>
                        )}
                        <div className="flex items-center gap-3 mt-2 text-sm text-muted-foreground">
                          <span>
                            {formatDistanceToNow(new Date(rejection.responded_at), {
                              addSuffix: true,
                              locale,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            }

            if (item.type === "lesson_moved") {
              const moved = item.data as LessonMovedRecord;
              return <LessonMovedNotice key={`moved-${moved.id}`} record={moved} isNew={isNew(moved.created_at)} />;
            }

            if (item.type === "incoming_reschedule") {
              const reschedule = item.data as IncomingReschedule;
              return (
                <Card key={`incoming-${reschedule.id}`} className="relative overflow-hidden">
                  {isNew(reschedule.created_at) && (
                    <div className="absolute top-0 right-0">
                      <Badge className="rounded-none rounded-bl-lg bg-primary text-primary-foreground text-xs px-2 py-1">
                        {t("new")}
                      </Badge>
                    </div>
                  )}
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-full bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center flex-shrink-0">
                        <ArrowRightLeft className="w-5 h-5 text-orange-600 dark:text-orange-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-medium text-foreground">
                          {reschedule.requested_by === "teacher"
                            ? (language === "ru" ? "Запрос на перенос от учителя" : "Мұғалімнен ауыстыру сұрауы")
                            : (language === "ru" ? "Запрос на перенос от автора" : "Автордан ауыстыру сұрауы")}
                        </p>
                        <p className="text-sm text-muted-foreground mt-1">
                          {reschedule.product_title}
                        </p>
                        <div className="flex items-center gap-2 text-xs mt-1">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {format(parseISO(slotAt(reschedule.old_date, reschedule.old_time).date), "d MMM", { locale })}
                          </span>
                          <span className="font-medium text-orange-500">{slotAt(reschedule.old_date, reschedule.old_time).time}</span>
                          <span className="text-muted-foreground">→</span>
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {format(parseISO(slotAt(reschedule.new_date, reschedule.new_time).date), "d MMM", { locale })}
                          </span>
                          <span className="font-medium text-orange-500">{slotAt(reschedule.new_date, reschedule.new_time).time}</span>
                        </div>
                        {reschedule.comment && (
                          <div className="mt-2 p-2 bg-orange-50 dark:bg-orange-900/20 rounded-md">
                            <p className="text-sm text-muted-foreground italic">
                              "{reschedule.comment}"
                            </p>
                          </div>
                        )}
                        <div className="flex items-center gap-3 mt-2 text-sm text-muted-foreground">
                          <span>
                            {formatDistanceToNow(new Date(reschedule.created_at), {
                              addSuffix: true,
                              locale,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            }

            const cancellation = item.data as BookingCancellation;
            return (
              <Card key={`cancel-${cancellation.id}`} className="relative overflow-hidden">
                {isNew(cancellation.cancelled_at) && (
                  <div className="absolute top-0 right-0">
                    <Badge className="rounded-none rounded-bl-lg bg-primary text-primary-foreground text-xs px-2 py-1">
                      {t("new")}
                    </Badge>
                  </div>
                )}
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center flex-shrink-0">
                      <Calendar className="w-5 h-5 text-destructive" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-base font-medium text-foreground">
                        {cancellation.cancelled_by === "teacher"
                          ? (language === "ru" ? "Запись отменена учителем" : "Мұғалім жазылуды болдырмады")
                          : (language === "ru" ? "Запись отменена автором" : "Автор жазылуды болдырмады")}
                      </p>
                      <p className="text-sm text-muted-foreground mt-1 line-clamp-2">
                        {cancellation.product_title}
                        {cancellation.schedule_title && ` • ${cancellation.schedule_title}`}
                      </p>
                      
                      {((cancellation.cancellation_reasons && cancellation.cancellation_reasons.length > 0) || cancellation.cancellation_comment) && (
                        <div className="mt-2 p-2 bg-destructive/5 rounded-md">
                          {cancellation.cancellation_reasons && cancellation.cancellation_reasons.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {cancellation.cancellation_reasons.map((reason: string, idx: number) => (
                                <Badge key={idx} variant="outline" className="text-xs px-2 py-0.5 border-destructive/30 text-destructive">
                                  {reason}
                                </Badge>
                              ))}
                            </div>
                          )}
                          {cancellation.cancellation_comment && (
                            <p className="text-sm text-muted-foreground mt-1.5 italic">
                              "{cancellation.cancellation_comment}"
                            </p>
                          )}
                        </div>
                      )}
                      
                      <div className="flex items-center gap-3 mt-2 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-4 h-4" />
                          {format(parseISO(slotAt(cancellation.slot_date, cancellation.slot_time).date), "d MMM", { locale })}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-4 h-4" />
                          {slotAt(cancellation.slot_date, cancellation.slot_time).time}
                        </span>
                        <span>
                          {formatDistanceToNow(new Date(cancellation.cancelled_at), {
                            addSuffix: true,
                            locale,
                          })}
                        </span>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default NotificationsTab;
