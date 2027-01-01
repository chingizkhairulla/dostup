import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/contexts/LanguageContext";
import { creatorCreds, invokeApi, studentCreds } from "@/lib/sessionApi";
import { useCreatorSimpleBookings, useSimplePurchases, useSimpleSubscriptions } from "@/hooks/useSimplePurchases";
import { useCreatorPendingPurchases } from "@/components/creator/CreatorPendingPayments";
import { usePriceNotifications } from "@/hooks/usePriceNotifications";
import { buildPaymentReminders } from "@/lib/paymentReminders";
import { marketplaceText } from "@/lib/marketplaceText";
import { formatPriceTenge } from "@/lib/catalog";
import { useAppNotifications } from "@/components/notifications/AppNotificationsList";
import {
  appRowToUnified,
  cleanPersonName,
  localizedTitle,
  mergeUnifiedNotifications,
  type UnifiedNotification,
} from "@/lib/notifications";

interface BookingCancellationRow {
  id: string;
  booking_id?: string;
  user_name?: string | null;
  product_title: string;
  product_id: string;
  schedule_id: string | null;
  schedule_title: string | null;
  slot_date: string;
  slot_time: string;
  cancelled_at: string;
  cancelled_by: string;
  cancellation_reasons: string[] | null;
  cancellation_comment: string | null;
}

interface BookingRescheduleRow {
  id: string;
  product_id: string;
  product_title: string;
  old_date: string;
  old_time: string;
  new_date: string;
  new_time: string;
  created_at: string;
  rescheduled_by?: string | null;
  user_name?: string | null;
}

function cancellationReason(c: BookingCancellationRow): string {
  if (c.cancellation_comment?.trim()) return c.cancellation_comment.trim();
  if (Array.isArray(c.cancellation_reasons) && c.cancellation_reasons.length > 0) {
    return c.cancellation_reasons.filter(Boolean).join(", ");
  }
  return "";
}

export function useCreatorUnifiedNotifications(creatorName: string | null, productIds: string[]) {
  const { language } = useLanguage();
  const { data: appRows = [], isLoading: appLoading } = useAppNotifications("creator", !!creatorName);
  const { data: bookings = [], isLoading: bookingsLoading } = useCreatorSimpleBookings(productIds);
  const { data: pendingPurchases = [], isLoading: purchasesLoading } = useCreatorPendingPurchases(creatorName);

  const { data: authorScheduleIds = [] } = useQuery({
    queryKey: ["creator-author-schedule-ids", productIds],
    queryFn: async () => {
      if (!productIds.length) return [];
      const data = await invokeApi<{ schedules: { id: string; title: string }[] }>("manage-schedules", {
        action: "list_schedules",
        ...creatorCreds(),
        productIds,
        creatorOnly: true,
      });
      return (data.schedules ?? []).map((s) => s.id);
    },
    enabled: productIds.length > 0,
  });

  const { data: cancellations = [], isLoading: cancellationsLoading } = useQuery<BookingCancellationRow[]>({
    queryKey: ["creator-cancellations", productIds, authorScheduleIds],
    queryFn: async () => {
      if (!productIds.length || !authorScheduleIds.length) return [];
      const data = await invokeApi<{ cancellations: BookingCancellationRow[] }>("manage-bookings", {
        action: "list_cancellations",
        ...creatorCreds(),
        productIds,
      });
      return (data.cancellations ?? [])
        .filter((c) => c.cancelled_by === "student" && (!c.schedule_id || authorScheduleIds.includes(c.schedule_id)))
        .slice(0, 50);
    },
    enabled: productIds.length > 0 && authorScheduleIds.length > 0,
  });

  const { data: movedLessons = [], isLoading: movedLoading } = useQuery<BookingRescheduleRow[]>({
    queryKey: ["student-moved-lessons-for-teacher", productIds, authorScheduleIds],
    queryFn: async () => {
      if (!productIds.length || !authorScheduleIds.length) return [];
      const data = await invokeApi<{ reschedules: BookingRescheduleRow[] }>("manage-bookings", {
        action: "list_reschedules",
        ...creatorCreds(),
        productIds,
        scheduleIds: authorScheduleIds,
      });
      return (data.reschedules ?? []).slice(0, 50);
    },
    enabled: productIds.length > 0 && authorScheduleIds.length > 0,
  });

  const notifications = useMemo(() => {
    const items: UnifiedNotification[] = [];
    const appPendingPurchaseIds = new Set<string>();

    for (const row of appRows) {
      const unified = appRowToUnified(row, "creator", language);
      if (row.kind === "pending_purchase" && typeof row.params?.purchaseId === "string") {
        appPendingPurchaseIds.add(row.params.purchaseId);
      }
      items.push(unified);
    }

    // Legacy pending purchases (only those not already represented in app_notifications)
    for (const p of pendingPurchases) {
      if (appPendingPurchaseIds.has(p.id)) continue;
      const person = cleanPersonName(p.user?.name, p.user?.nickname);
      const product = p.product?.title || "";
      items.push({
        id: `pending-${p.id}`,
        dedupKey: `pending:${p.id}`,
        kind: "pending_purchase",
        title: localizedTitle("pending_purchase", language),
        subtitle: [person, product].filter(Boolean).join(" · "),
        createdAt: p.latest_submission?.created_at || p.created_at,
        url: "/creator?tab=users&products=all",
        tone: "orange",
        icon: "bell",
      });
    }

    // Legacy bookings
    for (const b of Array.isArray(bookings) ? bookings : []) {
      if (!b.created_at) continue;
      const person = cleanPersonName(b.user?.name, null);
      const product = b.product?.title || b.schedule?.title || "";
      items.push({
        id: `booking-${b.id}`,
        dedupKey: `booking:${b.id}`,
        kind: "booking_created",
        title: localizedTitle("booking_created", language),
        subtitle: [person, product].filter(Boolean).join(" · "),
        date: b.time_slot?.date ?? null,
        time: b.time_slot?.start_time ?? null,
        createdAt: b.created_at,
        url: "/creator?tab=schedule",
        tone: "orange",
        icon: "bell",
      });
    }

    // Legacy cancellations
    for (const c of cancellations) {
      const person = cleanPersonName(c.user_name, null);
      items.push({
        id: `cancel-${c.id}`,
        dedupKey: `cancel:${c.booking_id || c.id}`,
        kind: "booking_cancelled",
        title: localizedTitle("booking_cancelled", language),
        subtitle: [person, c.product_title].filter(Boolean).join(" · "),
        date: c.slot_date,
        time: c.slot_time,
        reason: cancellationReason(c) || null,
        createdAt: c.cancelled_at,
        url: "/creator?tab=schedule",
        tone: "red",
        icon: "cancel",
      });
    }

    // Legacy student-moved lessons
    for (const r of movedLessons) {
      const person = cleanPersonName(r.user_name, null);
      items.push({
        id: `moved-${r.id}`,
        dedupKey: `reschedule:${r.id}`,
        kind: "booking_rescheduled",
        title: localizedTitle("booking_rescheduled", language),
        subtitle: [person, r.product_title].filter(Boolean).join(" · "),
        oldDate: r.old_date,
        oldTime: r.old_time,
        newDate: r.new_date,
        newTime: r.new_time,
        createdAt: r.created_at,
        url: "/creator?tab=schedule",
        tone: "orange",
        icon: "reschedule",
      });
    }

    return mergeUnifiedNotifications(items);
  }, [appRows, bookings, cancellations, language, movedLessons, pendingPurchases]);

  return {
    notifications,
    isLoading: appLoading && bookingsLoading && purchasesLoading && cancellationsLoading && movedLoading,
  };
}

export function useBuyerUnifiedNotifications(userId: string | undefined, purchasedProductIds: string[]) {
  const { language } = useLanguage();
  const priceCopy = marketplaceText(language);
  const { data: appRows = [], isLoading: appLoading } = useAppNotifications("buyer", !!userId);
  const { data: priceNotifications = [], isLoading: loadingPrices } = usePriceNotifications(userId);
  const { data: subscriptions = [] } = useSimpleSubscriptions();
  const { data: myPurchases = [] } = useSimplePurchases();

  const { data: pendingProductIds = [] } = useQuery({
    queryKey: ["student-pending-product-ids", userId],
    queryFn: async () => {
      if (!userId) return [] as string[];
      const data = await invokeApi<{ purchases: { product_id: string }[] }>("checkout", {
        action: "list_my_purchases",
        ...studentCreds(),
        status: "pending",
      });
      return [...new Set((data.purchases ?? []).map((p) => p.product_id))];
    },
    enabled: !!userId,
  });

  const { data: cancellations = [], isLoading: loadingCancellations } = useQuery<BookingCancellationRow[]>({
    queryKey: ["student-cancellations", userId],
    queryFn: async () => {
      if (!userId) return [];
      const data = await invokeApi<{ cancellations: BookingCancellationRow[] }>("manage-bookings", {
        action: "list_cancellations",
        ...studentCreds(),
      });
      return (data.cancellations ?? [])
        .filter((c) => c.cancelled_by === "creator" || c.cancelled_by === "teacher")
        .slice(0, 50);
    },
    enabled: !!userId,
  });

  const { data: confirmedPurchases = [], isLoading: loadingPurchases } = useQuery({
    queryKey: ["student-confirmed-purchases", userId],
    queryFn: async () => {
      if (!userId) return [];
      const data = await invokeApi<{
        purchases: {
          id: string;
          product_id: string;
          created_at?: string;
          confirmed_at?: string | null;
          product?: { title?: string } | null;
        }[];
      }>("checkout", {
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
        }))
        .filter((p) => !!p.confirmed_at)
        .slice(0, 50);
    },
    enabled: !!userId,
  });

  const { data: materialUnlocks = [], isLoading: loadingUnlocks } = useQuery({
    queryKey: ["student-material-unlocks", purchasedProductIds],
    queryFn: async () => {
      if (purchasedProductIds.length === 0) return [];
      const data = await invokeApi<{
        unlocks: { id: string; material_title: string; product_title: string; product_id: string; unlocked_at: string }[];
      }>("manage-materials", {
        action: "list_unlocks",
        ...studentCreds(),
      });
      return (data.unlocks ?? [])
        .filter((u) => !u.product_id || purchasedProductIds.includes(u.product_id))
        .slice(0, 50);
    },
    enabled: purchasedProductIds.length > 0,
  });

  const { data: movedLessons = [], isLoading: loadingMoved } = useQuery<BookingRescheduleRow[]>({
    queryKey: ["student-moved-lessons", userId],
    queryFn: async () => {
      if (!userId) return [];
      const data = await invokeApi<{ reschedules: BookingRescheduleRow[] }>("manage-bookings", {
        action: "list_reschedules",
        ...studentCreds(),
      });
      return (data.reschedules ?? []).filter((r) => r.rescheduled_by !== "student").slice(0, 50);
    },
    enabled: !!userId,
  });

  const paymentReminders = useMemo(
    () => buildPaymentReminders(subscriptions, myPurchases, pendingProductIds),
    [subscriptions, myPurchases, pendingProductIds],
  );

  const notifications = useMemo(() => {
    const items: UnifiedNotification[] = [];

    for (const row of appRows) {
      items.push(appRowToUnified(row, "buyer", language));
    }

    for (const n of priceNotifications) {
      items.push({
        id: `price-${n.id}`,
        dedupKey: `price:${n.id}`,
        kind: "price_change",
        title: priceCopy.priceChange,
        subtitle: n.product_title,
        extraText: priceCopy.renewalNotice(formatPriceTenge(n.price)),
        createdAt: n.created_at,
        url: `/checkout/${encodeURIComponent(n.product_id)}`,
        tone: "orange",
        icon: "bell",
      });
    }

    for (const r of paymentReminders) {
      items.push({
        id: `payment-${r.id}`,
        dedupKey: `payment_reminder:${r.productId}:${r.milestone}`,
        kind: "payment_soon",
        title: localizedTitle("payment_soon", language),
        subtitle: r.productTitle,
        createdAt: r.triggerDate,
        url: "/dashboard",
        tone: "orange",
        icon: "bell",
      });
    }

    for (const u of materialUnlocks) {
      items.push({
        id: `unlock-${u.id}`,
        dedupKey: `unlock:${u.id}`,
        kind: "material_unlocked",
        title: localizedTitle("material_unlocked", language),
        subtitle: [u.material_title, u.product_title].filter(Boolean).join(" · "),
        createdAt: u.unlocked_at,
        url: "/dashboard/materials",
        tone: "orange",
        icon: "bell",
      });
    }

    for (const p of confirmedPurchases) {
      items.push({
        id: `purchase-${p.id}`,
        dedupKey: `purchase:${p.id}`,
        kind: "access_opened",
        title: localizedTitle("access_opened", language),
        subtitle: p.product_title,
        createdAt: p.confirmed_at,
        url: "/dashboard",
        tone: "orange",
        icon: "bell",
      });
    }

    for (const r of movedLessons) {
      items.push({
        id: `moved-${r.id}`,
        dedupKey: `reschedule:${r.id}`,
        kind: "booking_rescheduled",
        title: localizedTitle("booking_rescheduled", language),
        subtitle: r.product_title,
        oldDate: r.old_date,
        oldTime: r.old_time,
        newDate: r.new_date,
        newTime: r.new_time,
        createdAt: r.created_at,
        url: "/dashboard/schedule",
        tone: "orange",
        icon: "reschedule",
      });
    }

    for (const c of cancellations) {
      items.push({
        id: `cancel-${c.id}`,
        dedupKey: `cancel:${c.booking_id || c.id}`,
        kind: "booking_cancelled",
        title: localizedTitle("booking_cancelled", language),
        subtitle: c.product_title,
        date: c.slot_date,
        time: c.slot_time,
        reason: cancellationReason(c) || null,
        createdAt: c.cancelled_at,
        url: "/dashboard/schedule",
        tone: "red",
        icon: "cancel",
      });
    }

    return mergeUnifiedNotifications(items);
  }, [
    appRows,
    cancellations,
    confirmedPurchases,
    language,
    materialUnlocks,
    movedLessons,
    paymentReminders,
    priceCopy,
    priceNotifications,
  ]);

  return {
    notifications,
    isLoading:
      appLoading && loadingPrices && loadingCancellations && loadingPurchases && loadingUnlocks && loadingMoved,
  };
}

export function useTeacherUnifiedNotifications(
  teacherName: string | null,
  productIds: string[],
  scheduleIds: string[],
  teacherSchedules: { id: string; title: string; product?: { title: string } | null }[],
) {
  const { language } = useLanguage();
  const { data: appRows = [], isLoading: appLoading } = useAppNotifications("teacher", !!teacherName);

  const { data: bookings = [], isLoading: bookingsLoading } = useQuery({
    queryKey: ["teacher-notification-bookings", scheduleIds],
    queryFn: async () => {
      if (!scheduleIds.length) return [];
      const slotsData = await invokeApi<{
        slots: { id: string; date: string; start_time: string; end_time: string; schedule_id: string; created_at?: string }[];
      }>("manage-schedules", {
        action: "list_slots",
        ...studentCreds(),
        scheduleIds,
      });
      const slots = slotsData.slots ?? [];
      const slotIds = slots.map((s) => s.id);
      if (!slotIds.length) return [];
      const bookingsData = await invokeApi<{
        bookings: {
          id: string;
          time_slot_id: string;
          schedule_id: string;
          status: string;
          created_at?: string;
          user: { id: string; name: string } | null;
        }[];
      }>("manage-schedules", {
        action: "list_bookings_for_slots",
        ...studentCreds(),
        slotIds,
      });
      const slotMap = new Map(slots.map((s) => [s.id, s]));
      const scheduleMap = new Map(teacherSchedules.map((s) => [s.id, s]));
      return (bookingsData.bookings ?? [])
        .filter((b) => b.status === "confirmed")
        .map((b) => {
          const slot = slotMap.get(b.time_slot_id);
          const schedule = scheduleMap.get(b.schedule_id);
          return {
            id: b.id,
            created_at: b.created_at || slot?.created_at || "",
            date: slot?.date ?? null,
            time: slot?.start_time ?? null,
            product: schedule?.product?.title || schedule?.title || "",
            name: b.user?.name || "",
          };
        })
        .slice(0, 50);
    },
    enabled: scheduleIds.length > 0,
  });

  const { data: cancellations = [], isLoading: cancellationsLoading } = useQuery<BookingCancellationRow[]>({
    queryKey: ["teacher-notification-cancellations", productIds],
    queryFn: async () => {
      if (!productIds.length) return [];
      const data = await invokeApi<{ cancellations: BookingCancellationRow[] }>("manage-bookings", {
        action: "list_cancellations",
        ...studentCreds(),
        productIds,
      });
      return (data.cancellations ?? []).filter((c) => c.cancelled_by === "student").slice(0, 50);
    },
    enabled: productIds.length > 0,
  });

  const { data: movedLessons = [], isLoading: movedLoading } = useQuery<BookingRescheduleRow[]>({
    queryKey: ["student-moved-lessons-for-teacher", productIds, scheduleIds],
    queryFn: async () => {
      if (!productIds.length || !scheduleIds.length) return [];
      const data = await invokeApi<{ reschedules: BookingRescheduleRow[] }>("manage-bookings", {
        action: "list_reschedules",
        ...studentCreds(),
        productIds,
        scheduleIds,
      });
      return (data.reschedules ?? []).slice(0, 50);
    },
    enabled: productIds.length > 0 && scheduleIds.length > 0,
  });

  const notifications = useMemo(() => {
    const items: UnifiedNotification[] = [];

    for (const row of appRows) {
      items.push(appRowToUnified(row, "teacher", language));
    }

    for (const b of bookings) {
      if (!b.created_at) continue;
      const person = cleanPersonName(b.name, null);
      items.push({
        id: `booking-${b.id}`,
        dedupKey: `booking:${b.id}`,
        kind: "booking_created",
        title: localizedTitle("booking_created", language),
        subtitle: [person, b.product].filter(Boolean).join(" · "),
        date: b.date,
        time: b.time,
        createdAt: b.created_at,
        url: "/teacher?tab=schedule",
        tone: "orange",
        icon: "bell",
      });
    }

    for (const c of cancellations) {
      const person = cleanPersonName(c.user_name, null);
      items.push({
        id: `cancel-${c.id}`,
        dedupKey: `cancel:${c.booking_id || c.id}`,
        kind: "booking_cancelled",
        title: localizedTitle("booking_cancelled", language),
        subtitle: [person, c.product_title].filter(Boolean).join(" · "),
        date: c.slot_date,
        time: c.slot_time,
        reason: cancellationReason(c) || null,
        createdAt: c.cancelled_at,
        url: "/teacher?tab=schedule",
        tone: "red",
        icon: "cancel",
      });
    }

    for (const r of movedLessons) {
      const person = cleanPersonName(r.user_name, null);
      items.push({
        id: `moved-${r.id}`,
        dedupKey: `reschedule:${r.id}`,
        kind: "booking_rescheduled",
        title: localizedTitle("booking_rescheduled", language),
        subtitle: [person, r.product_title].filter(Boolean).join(" · "),
        oldDate: r.old_date,
        oldTime: r.old_time,
        newDate: r.new_date,
        newTime: r.new_time,
        createdAt: r.created_at,
        url: "/teacher?tab=schedule",
        tone: "orange",
        icon: "reschedule",
      });
    }

    return mergeUnifiedNotifications(items);
  }, [appRows, bookings, cancellations, language, movedLessons]);

  return {
    notifications,
    isLoading: appLoading && bookingsLoading && cancellationsLoading && movedLoading,
  };
}
