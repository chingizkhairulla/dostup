import type {
  ProductDraftFormData,
  ProductMediaItem,
} from "@/components/creator/CreatorProductsTab";
import type { CatalogCategory } from "@/lib/catalog";
import {
  accessDaysFor,
  billingPeriodFor,
  createDefaultPricingOption,
  trialDaysFor,
  type PricingOptionFormItem,
} from "@/lib/pricingOptions";

import { serializeKaspiFields, filledPaymentMethods, isValidCardNumber } from "./paymentMethods";
import { isDefaultTrialText } from "@/components/creator/TrialSettings";

// The fallback option needs a fixed id: a random one would make every call
// produce a different payload, so saveKey() would never settle and the
// autosave would keep saving forever.
function optionsOf(form: ProductDraftFormData): PricingOptionFormItem[] {
  return form.pricingOptions && form.pricingOptions.length > 0
    ? form.pricingOptions
    : [createDefaultPricingOption("default")];
}

export function validateTaxonomyFields(
  form: ProductDraftFormData,
  categories?: CatalogCategory[],
): string | null {
  if (!form.categoryId) {
    return "Выберите категорию и подкатегорию";
  }
  const cat = categories?.find((c) => c.id === form.categoryId);
  const needsSubcategory = cat ? cat.subcategories.length > 0 : false;
  if (needsSubcategory && !form.subcategoryId) {
    return "Выберите категорию и подкатегорию";
  }
  return null;
}

export function buildTaxonomyPayload(form: ProductDraftFormData, categories: CatalogCategory[]) {
  const currentCategory = categories.find((c) => c.id === form.categoryId);
  const currentSubcategory = currentCategory?.subcategories.find((s) => s.id === form.subcategoryId);
  const isLessons = currentCategory?.slug === "lessons" || currentCategory?.slug === "online-lessons";

  return {
    category_id: form.categoryId,
    subcategory_id: form.subcategoryId || null,
    lesson_format: isLessons ? (currentSubcategory?.slug === "group" ? "group" : "individual") : null,
    product_format: form.productFormat === "offline" ? "offline" : "online",
    event_starts_at: null,
    capacity: null,
    billing_period: null,
    topic: form.topic || null,
  };
}

/** null = no limit, a number = the limit, undefined = not chosen yet (the field is required). */
export function parseMaxBuyers(value: string | undefined): number | null | undefined {
  if (value === "inf") return null;
  const n = Number(value);
  return value && Number.isInteger(n) && n >= 1 ? n : undefined;
}

/** Product fields of "Бесплатный пробный" (one for the whole product); a free product has no trial. */
export function trialPayload(form: ProductDraftFormData) {
  const { trial } = form;
  const on = Boolean(form.isPaid && trial?.enabled);
  const text = on ? trial.texts[trial.mode] ?? "" : "";
  return {
    has_free_trial: on,
    trial_mode: on ? trial.mode : null,
    trial_days: on && trial.mode === "period" ? trial.days : null,
    // The default text is not stored: each visitor then sees it in their own language.
    trial_button_text: on && !isDefaultTrialText(text) ? text.trim() || null : null,
  };
}

function paymentDetailsMissing(opt: PricingOptionFormItem): boolean {
  if (opt.paymentType === "recurring" && !opt.recurringInterval) return true;
  const filled = filledPaymentMethods(opt);
  if (!filled.length) return true;
  if (opt.kaspiPhone?.trim() && opt.kaspiPhone.replace(/\D/g, "").length < 5) return true;
  if (opt.kaspiCard?.trim() && !isValidCardNumber(opt.kaspiCard)) return true;
  return filled.some(method => method !== "link") && opt.bank === "other" && !opt.bankName?.trim();
}

/**
 * The first problem that stops a product from being saved, or null when it can be.
 * This has to be as strict as the form's own submit check: with autosave there is
 * no Save click to stop a paid product that nobody can actually pay for.
 */
export function validateProductForm(
  form: ProductDraftFormData,
  categories?: CatalogCategory[],
): string | null {
  const taxonomyError = validateTaxonomyFields(form, categories);
  if (!form.title?.trim() || taxonomyError) {
    return taxonomyError || "Заполните обязательные поля";
  }
  if (parseMaxBuyers(form.maxBuyers) === undefined) return "Укажите максимальное число покупателей";
  if (form.isPaid) {
    const options = form.pricingOptions ?? [];
    if (options.length === 0) return "Заполните обязательные поля";
    if (options.some((o) => !o.price || Number(o.price) <= 0)) {
      return "Укажите цену для всех вариантов оплаты";
    }
    if (options.some(paymentDetailsMissing)) return "Заполните обязательные поля";
    if (form.trial?.enabled && form.trial.mode === "period" && !(form.trial.days >= 1)) {
      return "Укажите длительность пробного";
    }
  }
  return null;
}

function serializeOption(opt: PricingOptionFormItem) {
  return {
    id: opt.id,
    payment_type: opt.paymentType,
    price: Number(opt.price) || 0,
    recurring_interval: opt.paymentType === "recurring" ? opt.recurringInterval : null,
    access_duration_days: accessDaysFor(opt),
    billing_period: billingPeriodFor(opt),
    has_free_trial: opt.hasFreeTrial,
    trial_days: trialDaysFor(opt),
    ...serializeKaspiFields(opt),
  };
}

/**
 * The auto message new buyers get in their chat. The text is kept while it is
 * off, so turning it back on restores it; blank text is saved as off, since
 * there would be nothing to send.
 *
 * The site can go live before the database has these columns. Until it does
 * (`welcomeMessageSupported` is false), they are sent only once the seller
 * turns the message on, so saving anything else keeps working.
 */
function buildWelcomeMessagePayload(form: ProductDraftFormData) {
  const text = (form.welcomeMessageText || "").trim();
  if (!form.welcomeMessageSupported && !form.welcomeMessageEnabled) return {};
  return {
    welcome_message_enabled: Boolean(form.welcomeMessageEnabled) && text !== "",
    welcome_message_text: text || null,
  };
}

/** The save failed because the database does not have the auto message columns yet. */
export function isWelcomeMessageNotReadyError(message: string | undefined | null): boolean {
  return /welcome_message_(enabled|text)/.test(message || "");
}

/** Everything both creating and updating a product send, straight from the form. */
export function buildCommonPayload(form: ProductDraftFormData, categories: CatalogCategory[]) {
  const options = optionsOf(form);
  const primary = options[0];
  const paid = form.isPaid;

  return {
    title: form.title,
    headline: form.description ? form.headline || null : null,
    description: form.description || null,
    price: paid ? Number(primary.price) : 0,
    kaspi_link: paid ? serializeKaspiFields(primary).kaspi_link : null,
    kaspi_phone: paid ? serializeKaspiFields(primary).kaspi_phone : null,
    payment_type: paid ? primary.paymentType : "one_time",
    recurring_interval: paid && primary.paymentType === "recurring" ? primary.recurringInterval : null,
    access_duration_days: paid ? accessDaysFor(primary) : null,
    ...trialPayload(form),
    pricing_options: paid ? options.map(serializeOption) : [],
    max_buyers: parseMaxBuyers(form.maxBuyers) ?? null,
    faq: (form.faq || [])
      .filter((it) => (it?.question || "").trim() || (it?.answer || "").trim())
      .map((it) => ({ question: (it?.question || "").trim(), answer: (it?.answer || "").trim() })),
    ...buildTaxonomyPayload(form, categories),
    ...buildWelcomeMessagePayload(form),
  };
}

/**
 * A brand-new product is always created private, so a draft that is saved
 * automatically as the seller types never reaches the marketplace on its own.
 */
export function buildCreatePayload(form: ProductDraftFormData, categories: CatalogCategory[]) {
  return {
    ...buildCommonPayload(form, categories),
    telegram_link: null,
    has_schedule: false,
    is_active: true,
    is_published: false,
  };
}

export type PersistableMedia = Pick<ProductMediaItem, "type" | "url" | "objectPosition">;

export function buildMediaPayload(media: PersistableMedia[]) {
  return {
    image_url: media.find((m) => m.type === "image")?.url || null,
    video_url: media.find((m) => m.type === "video")?.url || null,
    media: media.map((m) => ({ type: m.type, url: m.url, objectPosition: m.objectPosition })),
  };
}

/**
 * Stable text describing everything that would be saved. Two forms with the
 * same key would produce the same request, so an unchanged key means there is
 * nothing new to save. File contents are deliberately not part of it: a picked
 * file is identified by its id and url.
 */
export function saveKey(form: ProductDraftFormData, categories: CatalogCategory[]): string {
  return JSON.stringify({
    common: buildCommonPayload(form, categories),
    media: (form.media || []).map((m) => [m.id, m.type, m.url, m.objectPosition ?? null]),
  });
}
