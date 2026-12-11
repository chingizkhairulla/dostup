import type { BuyerSubscription } from "@/hooks/useSimplePurchases";

export interface PaymentReminderItem {
  id: string;
  productId: string;
  productTitle: string;
  expiresAt: string;
  triggerDate: string;
  daysLeft: number;
  milestone: "7d" | "1d" | "0d";
}

interface PurchaseExpiryLike {
  id: string;
  product_id: string;
  access_expires_at?: string | null;
  created_at?: string;
  product?: { title: string } | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function computeReminder(
  id: string,
  productId: string,
  productTitle: string,
  expiresAt: string,
  periodStart: string | undefined,
  now: Date,
): PaymentReminderItem | null {
  const endDate = new Date(expiresAt);
  if (Number.isNaN(endDate.getTime()) || endDate.getFullYear() >= 2999 || endDate <= now) {
    return null;
  }

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endDayStart = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  const daysLeft = Math.round((endDayStart.getTime() - todayStart.getTime()) / DAY_MS);

  if (daysLeft < 0 || daysLeft > 7) {
    return null;
  }

  let milestone: "7d" | "1d" | "0d";
  let milestoneDaysOffset: number;
  if (daysLeft === 0) {
    milestone = "0d";
    milestoneDaysOffset = 0;
  } else if (daysLeft === 1) {
    milestone = "1d";
    milestoneDaysOffset = 1;
  } else {
    milestone = "7d";
    milestoneDaysOffset = 7;
  }

  let triggerMs = endDayStart.getTime() - milestoneDaysOffset * DAY_MS;
  if (periodStart) {
    const startMs = new Date(periodStart).getTime();
    if (!Number.isNaN(startMs) && startMs > triggerMs) {
      triggerMs = Math.min(startMs, now.getTime());
    }
  }

  return {
    id: `${id}-${milestone}`,
    productId,
    productTitle,
    expiresAt,
    triggerDate: new Date(triggerMs).toISOString(),
    daysLeft,
    milestone,
  };
}

export function buildPaymentReminders(
  subscriptions: BuyerSubscription[],
  purchases: PurchaseExpiryLike[] = [],
  pendingProductIds: Iterable<string> = [],
  now: Date = new Date(),
): PaymentReminderItem[] {
  const pendingSet = new Set(pendingProductIds);
  const coveredProductIds = new Set<string>();
  const reminders: PaymentReminderItem[] = [];

  for (const sub of subscriptions) {
    if (!sub.has_access || sub.status === "cancelled") continue;
    coveredProductIds.add(sub.product_id);
    if (pendingSet.has(sub.product_id)) continue;

    const item = computeReminder(
      `sub-${sub.id}`,
      sub.product_id,
      sub.product?.title || "",
      sub.current_period_end,
      sub.current_period_start,
      now,
    );
    if (item) reminders.push(item);
  }

  for (const purchase of purchases) {
    if (!purchase.access_expires_at) continue;
    if (coveredProductIds.has(purchase.product_id) || pendingSet.has(purchase.product_id)) continue;

    const item = computeReminder(
      `purchase-${purchase.id}`,
      purchase.product_id,
      purchase.product?.title || "",
      purchase.access_expires_at,
      purchase.created_at,
      now,
    );
    if (item) reminders.push(item);
  }

  return reminders;
}
