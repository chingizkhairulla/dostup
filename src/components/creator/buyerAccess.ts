import { addYears, differenceInCalendarDays, startOfMonth, subMonths, subYears } from "date-fns";

export type BuyerPeriod = "month" | "quarter" | "half" | "year" | "all";

export const BUYER_PERIODS: BuyerPeriod[] = ["month", "quarter", "half", "year", "all"];

/** Start of the "bought within" window; null for all time. */
export function periodStart(period: BuyerPeriod, now = new Date()): Date | null {
  switch (period) {
    case "month":
      return startOfMonth(now);
    case "quarter":
      return subMonths(now, 3);
    case "half":
      return subMonths(now, 6);
    case "year":
      return subYears(now, 1);
    default:
      return null;
  }
}

export interface AccessSource {
  status: string;
  created_at: string;
  is_trial?: boolean | null;
  trial_ends_at?: string | null;
  access_expires_at?: string | null;
  subscription?: { current_period_end: string; status: string } | null;
}

/** When access (or the paid period of a subscription) ends; null means it never does. */
export function accessEnd(p: AccessSource): Date | null {
  if (p.subscription) return new Date(p.subscription.current_period_end);
  if (p.is_trial && p.trial_ends_at) return new Date(p.trial_ends_at);
  return p.access_expires_at ? new Date(p.access_expires_at) : null;
}

/** Far enough ahead that it reads as "forever" (a subscription opened with no end). */
const FOREVER_AFTER_YEARS = 100;

export type AccessUrgency = "forever" | "far" | "soon" | "very_soon" | "expired" | "closed";

/**
 * Colour-coded state of a buyer's access: far (more than two weeks left), soon (up to two
 * weeks), very soon (three days or less), expired, closed by the seller, or no end at all.
 */
export function accessUrgency(p: AccessSource, now = new Date()): { urgency: AccessUrgency; daysLeft: number | null } {
  if (p.status === "revoked") return { urgency: "closed", daysLeft: null };
  const end = accessEnd(p);
  if (!end || end > addYears(now, FOREVER_AFTER_YEARS)) return { urgency: "forever", daysLeft: null };
  const daysLeft = differenceInCalendarDays(end, now);
  if (end <= now) return { urgency: "expired", daysLeft: 0 };
  if (daysLeft <= 3) return { urgency: "very_soon", daysLeft };
  if (daysLeft <= 14) return { urgency: "soon", daysLeft };
  return { urgency: "far", daysLeft };
}

export const URGENCY_CLASSES: Record<AccessUrgency, string> = {
  forever: "bg-muted text-muted-foreground",
  far: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  soon: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  very_soon: "bg-red-500/15 text-red-600 dark:text-red-400",
  expired: "bg-red-500/10 text-red-600/80 dark:text-red-400/80",
  closed: "bg-muted text-muted-foreground",
};

function foreverLabel(language: string): string {
  if (language === "kk") return "Мерзімсіз";
  if (language === "en") return "Lifetime";
  return "Навсегда";
}

/** Formats a positive day count into a human-readable access period. */
export function formatAccessDuration(days: number, language: string = "ru"): string {
  if (days >= 28 && days <= 31) {
    return language === "kk" ? "1 ай" : language === "en" ? "1 month" : "1 месяц";
  }
  if (days >= 58 && days <= 62) {
    return language === "kk" ? "2 ай" : language === "en" ? "2 months" : "2 месяца";
  }
  if (days >= 88 && days <= 93) {
    return language === "kk" ? "3 ай" : language === "en" ? "3 months" : "3 месяца";
  }
  if (days >= 178 && days <= 185) {
    return language === "kk" ? "6 ай" : language === "en" ? "6 months" : "6 месяцев";
  }
  if (days >= 360 && days <= 366) {
    return language === "kk" ? "1 жыл" : language === "en" ? "1 year" : "1 год";
  }

  if (language === "kk") return `${days} күн`;
  if (language === "en") return days === 1 ? "1 day" : `${days} days`;

  const mod10 = days % 10;
  const mod100 = days % 100;
  let word = "дней";
  if (mod10 === 1 && mod100 !== 11) word = "день";
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) word = "дня";
  return `${days} ${word}`;
}

/**
 * Returns the period for which access was granted (e.g. "1 месяц", "35 дней", "Навсегда"),
 * even if the access has since expired or been closed by the seller.
 */
export function getGrantedAccessPeriod(
  purchase: AccessSource & { product?: { billing_period?: string | null } },
  language: string = "ru",
): string {
  const billingPeriod = purchase.product?.billing_period;
  if (billingPeriod === "month") return formatAccessDuration(30, language);
  if (billingPeriod === "quarter") return formatAccessDuration(90, language);
  if (billingPeriod === "year") return formatAccessDuration(365, language);

  const end = accessEnd(purchase);
  if (!end) return foreverLabel(language);

  const start = new Date(purchase.created_at);
  if (end > addYears(start, FOREVER_AFTER_YEARS)) return foreverLabel(language);

  const totalDays = differenceInCalendarDays(end, start);
  if (totalDays > 0) return formatAccessDuration(totalDays, language);

  return foreverLabel(language);
}
