import type { Language } from "./translations";
import { getCategoryDefinition, normalizeTopicKey } from "./taxonomyData";

export type LessonFormat = "individual" | "group";
export type ProductFormat = "any" | "online" | "offline";
export type ProductFormatValue = "online" | "offline";
export type BillingPeriod = "month" | "quarter" | "year";
export type CatalogSortMode = "best" | "budget";

export type CatalogInterest = {
  categorySlug: string | null;
  subcategorySlug: string | null;
  topic: string | null;
};

export type CatalogPreferences = {
  lastCategorySlug: string | null;
  format: ProductFormat;
  sort: CatalogSortMode;
  lastInterest: CatalogInterest | null;
};

export type CatalogTopicSubStats = {
  product_count: number;
  purchase_count: number;
  newest_at: string;
};

export type CatalogTopicItem = {
  name: string;
  normalized_name: string;
  product_count: number;
  purchase_count: number;
  newest_at: string;
  by_subcategory?: Record<string, CatalogTopicSubStats>;
};

export type CatalogProduct = {
  id: string;
  slug: string | null;
  title: string;
  headline: string | null;
  image_url: string | null;
  video_url?: string | null;
  media?: Array<{ type: "image" | "video"; url: string }> | null;
  price: number;
  has_schedule: boolean;
  created_at: string;
  category_id: string;
  category_slug: string;
  category_name_ru: string;
  category_name_kk: string;
  category_emoji: string;
  subcategory_id: string | null;
  subcategory_slug: string | null;
  subcategory_name_ru: string | null;
  subcategory_name_kk: string | null;
  subcategory_emoji?: string;
  lesson_format: LessonFormat | null;
  product_format?: ProductFormatValue;
  topic?: string | null;
  event_starts_at: string | null;
  capacity: number | null;
  billing_period: BillingPeriod | null;
  payment_type?: string | null;
  recurring_interval?: string | null;
  has_free_trial?: boolean;
  trial_days?: number | null;
  pricing_options?: any[] | null;
  seller_handle: string | null;
  seller_display_name: string | null;
  seller_avatar_url: string | null;
  seller_type: string | null;
  avg_rating?: number;
  review_count?: number;
  purchase_count?: number;
};

export type CatalogSubcategory = {
  id: string;
  slug: string;
  emoji?: string;
  name_ru: string;
  name_kk: string;
  sort_order: number;
  product_count: number;
  purchase_count?: number;
};

export type CatalogCategory = {
  id: string;
  slug: string;
  name_ru: string;
  name_kk: string;
  emoji: string;
  sort_order: number;
  product_count: number;
  purchase_count?: number;
  subcategories: CatalogSubcategory[];
  topics?: CatalogTopicItem[];
};

export type SellerStorefront = {
  handle: string;
  display_name: string | null;
  avatar_url: string | null;
  type: string;
  bio: string | null;
  created_at: string | null;
  avg_rating: number;
  review_count: number;
  sales_count: number;
  products: CatalogProduct[];
};

export const CATALOG_FILTER_THRESHOLD = 12;
export const VISIBLE_CATEGORY_COUNT = 4;

export const DEFAULT_VISIBLE_CATEGORY_SLUGS = [
  "lessons",
  "courses",
  "memberships",
  "events",
] as const;

export const CATALOG_BEST_WEIGHTS = {
  popularity: 0.6,
  quality: 0.4,
  bayesianM: 5,
} as const;

export type BestWeights = {
  popularity: number;
  quality: number;
  bayesianM: number;
};

export function computeBestScore(
  product: { purchase_count?: number; avg_rating?: number; review_count?: number },
  maxPurchasesInSelection: number,
  platformAvgRating: number,
  weights: BestWeights = CATALOG_BEST_WEIGHTS,
): number {
  const v = Math.max(0, Number(product.review_count) || 0);
  const r = Number(product.avg_rating) || 0;
  const c = Number(platformAvgRating) || 0;
  const m = Math.max(0, Number(weights.bayesianM));
  const ratingScore = v > 0 && v + m > 0 ? (v / (v + m)) * r + (m / (v + m)) * c : c;
  const quality = ratingScore / 5;
  const purchases = Math.max(0, Number(product.purchase_count) || 0);
  const maxP = Math.max(0, Number(maxPurchasesInSelection) || 0);
  const popularity = maxP > 0 ? Math.log(1 + purchases) / Math.log(1 + maxP) : 0;
  return weights.popularity * popularity + weights.quality * quality;
}

export function sortByBest<
  T extends { purchase_count?: number; avg_rating?: number; review_count?: number; created_at: string; id: string },
>(items: T[], platformAvgRating: number, weights: BestWeights = CATALOG_BEST_WEIGHTS): T[] {
  const maxPurchases = items.reduce((max, item) => Math.max(max, Number(item.purchase_count) || 0), 0);
  return [...items].sort((a, b) => {
    const aHasActivity = (Number(a.purchase_count) || 0) > 0 || (Number(a.review_count) || 0) > 0;
    const bHasActivity = (Number(b.purchase_count) || 0) > 0 || (Number(b.review_count) || 0) > 0;
    if (aHasActivity !== bHasActivity) return aHasActivity ? -1 : 1;
    const scoreDiff =
      computeBestScore(b, maxPurchases, platformAvgRating, weights) -
      computeBestScore(a, maxPurchases, platformAvgRating, weights);
    if (Math.abs(scoreDiff) > 1e-9) return scoreDiff;
    const timeDiff = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });
}

export function computeVisibleCategories(
  categories: CatalogCategory[],
  lastCategorySlug: string | null,
  count = VISIBLE_CATEGORY_COUNT,
): CatalogCategory[] {
  if (categories.length <= count) {
    if (!lastCategorySlug) return categories;
    const selected = categories.find((c) => c.slug === lastCategorySlug);
    if (!selected) return categories;
    return [selected, ...categories.filter((c) => c.slug !== lastCategorySlug)];
  }

  const defaultRank = new Map<string, number>();
  DEFAULT_VISIBLE_CATEGORY_SLUGS.forEach((slug, index) => defaultRank.set(slug, index));

  const rest = categories
    .filter((c) => c.slug !== lastCategorySlug)
    .sort((a, b) => {
      const pDiff = (Number(b.purchase_count) || 0) - (Number(a.purchase_count) || 0);
      if (pDiff !== 0) return pDiff;
      const aDef = defaultRank.get(a.slug) ?? 99;
      const bDef = defaultRank.get(b.slug) ?? 99;
      if (aDef !== bDef) return aDef - bDef;
      return a.sort_order - b.sort_order;
    });

  const picked: CatalogCategory[] = [];
  if (lastCategorySlug) {
    const selected = categories.find((c) => c.slug === lastCategorySlug);
    if (selected) picked.push(selected);
  }
  for (const cat of rest) {
    if (picked.length >= count) break;
    picked.push(cat);
  }
  return picked;
}

export function promoteCategoryToFirst(
  currentSlugs: string[],
  chosenSlug: string,
  categories: CatalogCategory[],
  count = VISIBLE_CATEGORY_COUNT,
): string[] {
  const valid = new Set(categories.map((c) => c.slug));
  if (!valid.has(chosenSlug)) return currentSlugs.slice(0, count);
  const next = [chosenSlug, ...currentSlugs.filter((slug) => slug !== chosenSlug && valid.has(slug))];
  if (next.length < count) {
    for (const cat of categories) {
      if (next.length >= count) break;
      if (!next.includes(cat.slug)) next.push(cat.slug);
    }
  }
  return next.slice(0, count);
}

export function reorderWithSelectedFirst<T>(
  items: T[],
  selectedKey: string,
  getKey: (item: T) => string,
): T[] {
  if (!selectedKey) return items;
  const targetNorm = normalizeTopicKey(selectedKey);
  const index = items.findIndex((item) => {
    const key = getKey(item);
    return key === selectedKey || (targetNorm !== "" && normalizeTopicKey(key) === targetNorm);
  });
  if (index <= 0) return items;
  return [items[index], ...items.slice(0, index), ...items.slice(index + 1)];
}

export function getActiveTopicsForScope(
  category: CatalogCategory | undefined,
  subcategorySlug: string,
): CatalogTopicItem[] {
  if (!category?.topics?.length) return [];
  if (!subcategorySlug) {
    return category.topics
      .filter((topic) => (Number(topic.product_count) || 0) > 0)
      .sort((a, b) => {
        const pDiff = (Number(b.purchase_count) || 0) - (Number(a.purchase_count) || 0);
        if (pDiff !== 0) return pDiff;
        return new Date(b.newest_at).getTime() - new Date(a.newest_at).getTime();
      });
  }
  const result: CatalogTopicItem[] = [];
  for (const topic of category.topics) {
    const subStats = topic.by_subcategory?.[subcategorySlug];
    if (subStats && (Number(subStats.product_count) || 0) > 0) {
      result.push({
        ...topic,
        product_count: subStats.product_count,
        purchase_count: subStats.purchase_count,
        newest_at: subStats.newest_at,
      });
    }
  }
  return result.sort((a, b) => {
    const pDiff = (Number(b.purchase_count) || 0) - (Number(a.purchase_count) || 0);
    if (pDiff !== 0) return pDiff;
    return new Date(b.newest_at).getTime() - new Date(a.newest_at).getTime();
  });
}

export function resolveTopicForSubcategory(
  category: CatalogCategory | undefined,
  subcategorySlug: string,
  topic: string,
): string {
  const topicKey = normalizeTopicKey(topic);
  if (!topicKey) return "";
  const nextActiveTopics = getActiveTopicsForScope(category, subcategorySlug);
  return nextActiveTopics.some((item) => normalizeTopicKey(item.name) === topicKey) ? topic : "";
}

export function sellerRating(products: Pick<CatalogProduct, "avg_rating" | "review_count">[]): {
  avg: number;
  count: number;
} {
  let count = 0;
  let weighted = 0;
  for (const product of products) {
    const reviews = Number(product.review_count) || 0;
    const rating = Number(product.avg_rating) || 0;
    count += reviews;
    weighted += rating * reviews;
  }
  return { avg: count > 0 ? weighted / count : 0, count };
}

export function pluralRu(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function sellerReviewsLabel(count: number, language: string) {
  if (language === "kk") return `${count} пікір`;
  return `${count} ${pluralRu(count, "отзыв", "отзыва", "отзывов")}`;
}

export function sellerSalesLabel(count: number, language: string) {
  if (language === "kk") return `${count} сатылым`;
  return `${count} ${pluralRu(count, "продажа", "продажи", "продаж")}`;
}

export function productHref(product: { id: string; slug?: string | null }) {
  return `/p/${encodeURIComponent(product.slug || product.id)}`;
}

export function formatPriceTenge(price: number) {
  const amount = new Intl.NumberFormat("ru-KZ", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(price) || 0);
  return `${amount}\u00A0₸`;
}

export function isLessonFormat(value: string | null | undefined): value is LessonFormat {
  return value === "individual" || value === "group";
}

export function isProductFormatValue(value: string | null | undefined): value is ProductFormatValue {
  return value === "online" || value === "offline";
}

export function isBillingPeriod(value: string | null | undefined): value is BillingPeriod {
  return value === "month" || value === "quarter" || value === "year";
}

const NEW_PRODUCT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export function isNewProduct(createdAt: string | null | undefined): boolean {
  if (!createdAt) return false;
  const created = new Date(createdAt).getTime();
  if (Number.isNaN(created)) return false;
  return Date.now() - created < NEW_PRODUCT_WINDOW_MS;
}

const englishCategories: Readonly<Record<string, string>> = {
  lessons: "Lessons",
  consultations: "Consultations",
  courses: "Courses",
  guides: "Guides",
  checklists: "Checklists",
  templates: "Templates",
  books: "Books",
  programs: "Programs",
  memberships: "Memberships",
  services: "Services",
  communities: "Communities",
  events: "Events",
  "online-lessons": "Online lessons",
  subscriptions: "Subscriptions",
  materials: "Materials",
};

const englishSubcategories: Readonly<Record<string, string>> = {
  individual: "One-on-one",
  group: "Group lessons",
  ebooks: "E-books",
  audiobooks: "Audiobooks",
  workouts: "Workouts",
  nutrition: "Nutrition",
  education: "Learning",
  business: "Business",
  educational: "Educational",
  entertainment: "Entertainment",
  sports: "Sports",
  exams: "Exams",
  "video-courses": "🎥 Video courses",
  files: "📁 Files",
  online: "🌐 Online",
  offline: "📍 In person",
};

export function categoryLabel(
  category: Pick<CatalogCategory, "name_ru" | "name_kk"> & { slug?: string },
  language: Language,
) {
  if (language === "en" && category.slug) {
    return englishCategories[category.slug] ?? category.name_ru;
  }
  return language === "kk" ? category.name_kk : category.name_ru;
}

export function productCategoryLabel(
  product: Pick<CatalogProduct, "category_name_ru" | "category_name_kk"> & { category_slug?: string },
  language: Language,
) {
  return categoryLabel(
    {
      slug: product.category_slug,
      name_ru: product.category_name_ru,
      name_kk: product.category_name_kk,
    },
    language,
  );
}

export function subcategoryEmoji(
  subcategory: Pick<CatalogSubcategory, "slug" | "emoji">,
  categorySlug?: string,
): string {
  if (subcategory.emoji) return subcategory.emoji;
  if (categorySlug) {
    const def = getCategoryDefinition(categorySlug);
    const subDef = def?.subcategories.find((s) => s.slug === subcategory.slug);
    if (subDef?.emoji) return subDef.emoji;
  }
  return "";
}

export function subcategoryLabel(
  subcategory: Pick<CatalogSubcategory, "name_ru" | "name_kk"> & { slug?: string },
  language: Language,
) {
  if (subcategory.slug === "group" || subcategory.name_ru === "Групповые занятия") {
    return { en: "Group lessons", kk: "Топта", ru: "В группе" }[language];
  }
  if (language === "en" && subcategory.slug) {
    return englishSubcategories[subcategory.slug] ?? subcategory.name_ru;
  }
  return language === "kk" ? subcategory.name_kk : subcategory.name_ru;
}

export function billingPeriodLabel(period: BillingPeriod, language: Language) {
  const labels: Record<BillingPeriod, Record<Language, string>> = {
    month: { ru: "в месяц", kk: "айына", en: "per month" },
    quarter: { ru: "в квартал", kk: "тоқсанына", en: "per quarter" },
    year: { ru: "в год", kk: "жылына", en: "per year" },
  };
  return labels[period][language];
}

const RECURRING_CATEGORY_SLUGS = new Set(["subscriptions", "memberships", "services", "communities"]);

export function formatCatalogPrice(
  product: Pick<CatalogProduct, "price" | "category_slug" | "billing_period">,
  language: Language,
) {
  const price = formatPriceTenge(product.price);
  if (RECURRING_CATEGORY_SLUGS.has(product.category_slug) && product.billing_period) {
    return `${price} ${billingPeriodLabel(product.billing_period, language)}`;
  }
  return price;
}

export function formatEventDate(iso: string, language: Language) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (language === "en") {
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }
  const months =
    language === "kk"
      ? ["қаң", "ақп", "нау", "сәу", "мам", "мау", "шіл", "там", "қыр", "қаз", "қар", "жел"]
      : ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  const day = date.getDate();
  const month = months[date.getMonth()] || "";
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const year = date.getFullYear();
  const yearPart = year !== new Date().getFullYear() ? ` ${year}` : "";
  return `${day} ${month}${yearPart}, ${hours}:${minutes}`;
}

const CATALOG_GAP = 24;
const CATALOG_MIN_CARD = 220;

export function catalogColumnCount(width: number, gap = CATALOG_GAP, minCard = CATALOG_MIN_CARD) {
  if (width <= 0) return 1;
  let columns = 1;
  if (width >= 1100) columns = 4;
  else if (width >= 820) columns = 3;
  else if (width >= 560) columns = 2;
  while (columns > 1) {
    const card = (width - gap * (columns - 1)) / columns;
    if (card >= minCard) break;
    columns -= 1;
  }
  return columns;
}
