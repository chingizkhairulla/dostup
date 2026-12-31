import { differenceInDays, differenceInHours, differenceInMinutes, format, parseISO } from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import type { Language } from "@/lib/translations";

export type NotificationTone = "orange" | "red";
export type NotificationIconKind = "bell" | "cancel" | "reschedule";

export interface UnifiedNotification {
  /** Unique React key */
  id: string;
  /** Deduplication key across app_notifications and legacy tables */
  dedupKey: string;
  kind: string;
  title: string;
  /** Subtitle line: "{name} · {product}", "{product}", or "{sender}: {preview}" */
  subtitle: string;
  /** For regular booking notifications */
  date?: string | null;
  time?: string | null;
  /** For rescheduled booking notifications */
  oldDate?: string | null;
  oldTime?: string | null;
  newDate?: string | null;
  newTime?: string | null;
  /** For cancelled bookings */
  reason?: string | null;
  /** Extra single line (e.g. price change notice) */
  extraText?: string | null;
  createdAt: string;
  url: string;
  tone: NotificationTone;
  icon: NotificationIconKind;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isTechnicalName(raw?: string | null): boolean {
  const s = (raw ?? "").trim();
  if (!s) return true;
  if (s === "—" || s === "-") return true;
  if (UUID_RE.test(s)) return true;
  if (/^(buyer|creator|onboarding|teacher|user|profile):/i.test(s)) return true;
  return false;
}

export function cleanPersonName(name?: string | null, nickname?: string | null): string {
  const n = (name ?? "").trim();
  if (!isTechnicalName(n)) return n;
  const nick = (nickname ?? "").trim();
  if (!isTechnicalName(nick)) return nick;
  return "";
}

export function formatNotifDate(
  dateStr: string | null | undefined,
  language: Language,
  convertDate?: (date: string, time: string) => { date: string; time: string },
  timeStr?: string | null,
): string {
  if (!dateStr) return "";
  const raw = String(dateStr).slice(0, 10);
  const effectiveDate = convertDate && timeStr ? convertDate(raw, String(timeStr).slice(0, 5)).date : raw;
  try {
    const parsed = parseISO(effectiveDate);
    if (Number.isNaN(parsed.getTime())) return effectiveDate;
    const locale = { en: enUS, kk, ru }[language] ?? ru;
    if (language === "en") {
      return format(parsed, "MMM d, EEE", { locale });
    }
    const dayMonth = format(parsed, "d MMM", { locale });
    const wd = format(parsed, "EEEEEE", { locale });
    const weekday = wd.charAt(0).toUpperCase() + wd.slice(1);
    return `${dayMonth}, ${weekday}`;
  } catch {
    return effectiveDate;
  }
}

export function formatNotifTime(
  dateStr: string | null | undefined,
  timeStr: string | null | undefined,
  convertDate?: (date: string, time: string) => { date: string; time: string },
): string {
  if (!timeStr) return "";
  const rawTime = String(timeStr).slice(0, 5);
  if (convertDate && dateStr) {
    return convertDate(String(dateStr).slice(0, 10), rawTime).time;
  }
  return rawTime;
}

export function formatRelativeTime(createdAt: string | null | undefined, language: Language): string {
  if (!createdAt) return "";
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return "";
  const now = new Date();
  const minutes = Math.max(0, differenceInMinutes(now, created));
  const hours = Math.max(0, differenceInHours(now, created));
  const days = Math.max(0, differenceInDays(now, created));

  if (minutes < 1) {
    return language === "ru" ? "только что" : language === "kk" ? "дәл қазір" : "just now";
  }
  if (minutes < 60) {
    return language === "ru"
      ? `${minutes} мин назад`
      : language === "kk"
        ? `${minutes} мин бұрын`
        : `${minutes}m ago`;
  }
  if (hours < 24) {
    if (language === "ru") {
      const mod10 = hours % 10;
      const mod100 = hours % 100;
      const word = mod10 === 1 && mod100 !== 11 ? "час" : mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20) ? "часа" : "часов";
      return `${hours} ${word} назад`;
    }
    return language === "kk" ? `${hours} сағ бұрын` : `${hours}h ago`;
  }
  if (days === 1) {
    return language === "ru" ? "вчера" : language === "kk" ? "кеше" : "yesterday";
  }
  if (days < 30) {
    if (language === "ru") {
      const mod10 = days % 10;
      const mod100 = days % 100;
      const word = mod10 === 1 && mod100 !== 11 ? "день" : mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20) ? "дня" : "дней";
      return `${days} ${word} назад`;
    }
    return language === "kk" ? `${days} күн бұрын` : `${days}d ago`;
  }
  const months = Math.max(1, Math.floor(days / 30));
  if (months < 12) {
    if (language === "ru") {
      const mod10 = months % 10;
      const mod100 = months % 100;
      const word = mod10 === 1 && mod100 !== 11 ? "месяц" : mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20) ? "месяца" : "месяцев";
      return `${months} ${word} назад`;
    }
    return language === "kk" ? `${months} ай бұрын` : `${months}mo ago`;
  }
  const years = Math.max(1, Math.floor(days / 365));
  if (language === "ru") {
    const mod10 = years % 10;
    const mod100 = years % 100;
    const word = mod10 === 1 && mod100 !== 11 ? "год" : mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20) ? "года" : "лет";
    return `${years} ${word} назад`;
  }
  return language === "kk" ? `${years} жыл бұрын` : `${years}y ago`;
}

export function isNotificationNew(createdAt: string | null | undefined, compareDate: Date): boolean {
  if (!createdAt) return false;
  const ts = new Date(createdAt).getTime();
  if (Number.isNaN(ts)) return false;
  return ts > compareDate.getTime();
}

export function defaultCompareDate(lastViewedAt?: Date | null): Date {
  return lastViewedAt ?? new Date(Date.now() - 24 * 60 * 60 * 1000);
}

/** Merge app_notifications and legacy records, removing duplicates and sorting newest first. */
export function mergeUnifiedNotifications(items: UnifiedNotification[]): UnifiedNotification[] {
  const seen = new Set<string>();
  const result: UnifiedNotification[] = [];
  const sorted = [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  for (const item of sorted) {
    if (!item.createdAt) continue;
    if (seen.has(item.dedupKey)) continue;
    seen.add(item.dedupKey);
    result.push(item);
  }
  return result;
}

export interface AppNotificationRow {
  id: string;
  product_id: string | null;
  kind: string;
  title: string;
  body: string;
  params?: Record<string, string | number | boolean | null | undefined> | null;
  url?: string | null;
  created_at: string;
}

const TITLES: Record<string, Record<Language, string>> = {
  payment_allowed: { ru: "Вам открыли оплату", kk: "Сізге төлем ашылды", en: "Payment is open for you" },
  access_opened: { ru: "Доступ открыт", kk: "Қолжетімділік ашылды", en: "Access opened" },
  purchase_confirmed: { ru: "Доступ открыт", kk: "Қолжетімділік ашылды", en: "Access opened" },
  waitlist_removed: { ru: "Вас убрали из листа ожидания", kk: "Сізді күту тізімінен алып тастады", en: "You were removed from the waiting list" },
  seat_opened: { ru: "Место освободилось", kk: "Орын босады", en: "A seat opened up" },
  trial_ending: { ru: "Пробный доступ закончится завтра", kk: "Сынақ қолжетімділігі ертең аяқталады", en: "Trial access ends tomorrow" },
  trial_ended: { ru: "Пробный доступ окончен", kk: "Сынақ қолжетімділігі аяқталды", en: "Trial access ended" },
  payment_soon: { ru: "Скоро оплата", kk: "Жақында төлем", en: "Payment due soon" },
  booking_tomorrow: { ru: "Запись завтра", kk: "Ертең жазылу", en: "Booking tomorrow" },
  booking_in_2h: { ru: "Запись через 2 часа", kk: "2 сағаттан кейін жазылу", en: "Booking in 2 hours" },
  booking_rescheduled: { ru: "Запись перенесена", kk: "Жазылу ауыстырылды", en: "Booking rescheduled" },
  channel_message: { ru: "Новое сообщение в канале", kk: "Арнада жаңа хабарлама", en: "New channel message" },
  pending_purchase: { ru: "Новый покупатель ждёт доступ", kk: "Жаңа сатып алушы қолжетімділікті күтуде", en: "New buyer waiting for access" },
  waitlist_left: { ru: "Вышел из листа ожидания", kk: "Күту тізімінен шықты", en: "Left the waiting list" },
  seats_free: { ru: "Места освободились", kk: "Орындар босады", en: "Seats opened up" },
  seats_auto_opened: { ru: "Места освободились", kk: "Орындар босады", en: "Seats opened up" },
  booking_created: { ru: "Новая запись", kk: "Жаңа жазылу", en: "New booking" },
  booking_cancelled: { ru: "Запись отменена", kk: "Жазылу тоқтатылды", en: "Booking cancelled" },
  new_message: { ru: "Новое сообщение", kk: "Жаңа хабарлама", en: "New message" },
  material_unlocked: { ru: "Материал доступен", kk: "Материал қолжетімді", en: "Material available" },
};

const SUPPORT_LABEL: Record<Language, string> = { ru: "Поддержка", kk: "Қолдау", en: "Support" };

export function appRowToUnified(
  row: AppNotificationRow,
  side: "buyer" | "creator" | "teacher",
  language: Language,
): UnifiedNotification {
  const params = row.params ?? {};
  const str = (key: string) => (typeof params[key] === "string" ? String(params[key]).trim() : "");
  const title = TITLES[row.kind]?.[language] ?? row.title;
  const product = str("product");
  const person = cleanPersonName(str("name"), str("nickname"));
  const preview = str("preview");
  const isSupport = Boolean(params.isSupport);

  let subtitle = "";
  if (row.kind === "new_message") {
    const sender = isSupport ? SUPPORT_LABEL[language] : person;
    subtitle = [sender, preview].filter(Boolean).join(": ");
  } else if (row.kind === "channel_message") {
    subtitle = [product, preview].filter(Boolean).join(": ");
  } else if (
    row.kind === "seats_free" ||
    row.kind === "seats_auto_opened" ||
    row.kind === "seat_opened" ||
    row.kind === "payment_allowed" ||
    row.kind === "access_opened" ||
    row.kind === "purchase_confirmed" ||
    row.kind === "waitlist_removed" ||
    row.kind === "trial_ending" ||
    row.kind === "trial_ended" ||
    row.kind === "payment_soon" ||
    row.kind === "booking_tomorrow" ||
    row.kind === "booking_in_2h"
  ) {
    subtitle = product || row.body;
  } else {
    subtitle = [person, product].filter(Boolean).join(" · ") || row.body;
  }

  let dedupKey = `app:${row.id}`;
  const bookingId = str("bookingId");
  const cancellationId = str("cancellationId");
  const rescheduleId = str("rescheduleId");
  const purchaseId = str("purchaseId");
  if (row.kind === "booking_created" && bookingId) dedupKey = `booking:${bookingId}`;
  else if (row.kind === "booking_cancelled" && bookingId) dedupKey = `cancel:${bookingId}`;
  else if (row.kind === "booking_cancelled" && cancellationId) dedupKey = `cancel:${cancellationId}`;
  else if (row.kind === "booking_rescheduled" && rescheduleId) dedupKey = `reschedule:${rescheduleId}`;
  else if ((row.kind === "access_opened" || row.kind === "purchase_confirmed") && purchaseId) dedupKey = `purchase:${purchaseId}`;

  const defaultUrl =
    side === "creator"
      ? row.kind.startsWith("booking_")
        ? "/creator?tab=schedule"
        : row.kind === "new_message"
          ? "/creator?tab=announcements"
          : "/creator?tab=users&products=all"
      : side === "teacher"
        ? row.kind === "new_message"
          ? "/teacher?tab=support"
          : "/teacher?tab=schedule"
        : row.kind.startsWith("booking_")
          ? "/dashboard/schedule"
          : row.kind === "channel_message" || row.kind === "new_message"
            ? "/dashboard/announcements"
            : row.kind === "material_unlocked"
              ? "/dashboard/materials"
              : "/dashboard";

  const tone: NotificationTone = row.kind === "booking_cancelled" ? "red" : "orange";
  const icon: NotificationIconKind =
    row.kind === "booking_cancelled"
      ? "cancel"
      : row.kind === "booking_rescheduled"
        ? "reschedule"
        : "bell";

  return {
    id: `app-${row.id}`,
    dedupKey,
    kind: row.kind,
    title,
    subtitle,
    date: str("date") || null,
    time: str("time") || null,
    oldDate: str("oldDate") || null,
    oldTime: str("oldTime") || null,
    newDate: str("newDate") || null,
    newTime: str("newTime") || null,
    reason: str("reason") || null,
    createdAt: row.created_at,
    url: row.url || defaultUrl,
    tone,
    icon,
  };
}

export function localizedTitle(kind: string, language: Language): string {
  return TITLES[kind]?.[language] ?? kind;
}
