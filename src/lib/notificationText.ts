import type { TranslationKey } from "@/lib/translations";

export interface AppNotification {
  id: string;
  product_id: string | null;
  kind: string;
  title: string;
  body: string;
  /** Product title, person's name, count: the text is built in the reader's language from these. */
  params?: Record<string, string | number> | null;
  created_at: string;
}

type Texts = { title: TranslationKey; body?: TranslationKey | "product" };

/** How each kind of notification reads; unknown kinds fall back to the stored Russian text. */
const TEXTS: Record<string, Texts> = {
  payment_allowed: { title: "notif_payment_allowed_title", body: "notif_payment_allowed_body" },
  waitlist_removed: { title: "notif_waitlist_removed_title", body: "product" },
  waitlist_left: { title: "notif_waitlist_left_title", body: "product" },
  seat_opened: { title: "notif_seat_opened_title", body: "notif_seat_opened_body" },
  seats_auto_opened: { title: "notif_seats_title", body: "notif_seats_auto_opened_body" },
  seats_free: { title: "notif_seats_title", body: "notif_seats_free_body" },
  trial_ended: { title: "notif_trial_ended_title", body: "product" },
  trial_ending: { title: "notif_trial_ending_title", body: "product" },
  // «Новое сообщение — {имя}: …» in a personal chat, and the same from «Поддержка».
  new_message: { title: "notif_new_message_title", body: "notif_new_message_body" },
  support_message: { title: "notif_new_message_title", body: "notif_support_message_body" },
};

/** The row in the reader's language; unknown kinds keep the stored Russian text. */
export function localized(
  item: AppNotification,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): { title: string; body: string } {
  const texts = TEXTS[item.kind];
  const params = item.params ?? {};
  if (!texts || !Object.keys(params).length) return { title: item.title, body: item.body };
  const body =
    texts.body === "product" ? String(params.product ?? item.body ?? "") : texts.body ? t(texts.body, params) : item.body;
  return { title: t(texts.title, params), body };
}
