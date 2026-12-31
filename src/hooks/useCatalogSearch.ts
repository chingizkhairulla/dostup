import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  CATALOG_FILTER_THRESHOLD,
  isBillingPeriod,
  isLessonFormat,
  isProductFormatValue,
  type BillingPeriod,
  type CatalogCategory,
  type CatalogInterest,
  type CatalogProduct,
  type LessonFormat,
  type ProductFormat,
} from "@/lib/catalog";
import { getCategoryDefinition } from "@/lib/taxonomyData";

export type CatalogSort =
  | "best"
  | "budget"
  | "bestsellers"
  | "for_you"
  | "newest"
  | "oldest"
  | "price_asc"
  | "price_desc"
  | "rating"
  | "popular"
  | "trending";

export type CatalogFilters = {
  q?: string;
  categorySlug?: string;
  subcategorySlug?: string;
  topic?: string;
  format?: ProductFormat;
  lessonFormat?: LessonFormat | "";
  billingPeriod?: BillingPeriod | "";
  minPrice?: number | null;
  maxPrice?: number | null;
  sort?: CatalogSort;
  onlyNew?: boolean;
  onlyPurchased?: boolean;
};

function asCatalogRows(data: unknown): CatalogProduct[] {
  if (!Array.isArray(data)) return [];
  return data.map((row) => {
    const item = row as CatalogProduct;
    return {
      ...item,
      price: Number(item.price) || 0,
      has_schedule: Boolean(item.has_schedule),
      category_emoji: item.category_emoji || "",
      subcategory_emoji: item.subcategory_emoji || "",
      lesson_format: isLessonFormat(item.lesson_format) ? item.lesson_format : null,
      product_format: isProductFormatValue(item.product_format) ? item.product_format : "online",
      billing_period: isBillingPeriod(item.billing_period) ? item.billing_period : null,
      capacity: item.capacity == null ? null : Number(item.capacity),
      avg_rating: item.avg_rating != null ? Number(item.avg_rating) : 0,
      review_count: item.review_count != null ? Number(item.review_count) : 0,
      purchase_count: item.purchase_count != null ? Number(item.purchase_count) : 0,
      topic: item.topic ?? null,
    };
  });
}

async function searchCatalog(filters: CatalogFilters, limit = 48, offset = 0) {
  const formatParam = filters.format === "online" || filters.format === "offline" ? filters.format : null;
  const sortParam = filters.sort || "best";
  const baseArgs = {
    q: filters.q?.trim() || null,
    p_category_slug: filters.categorySlug?.trim() || null,
    p_subcategory_slug: filters.subcategorySlug?.trim() || null,
    p_lesson_format: filters.lessonFormat || null,
    p_billing_period: filters.billingPeriod || null,
    p_min: filters.minPrice ?? null,
    p_max: filters.maxPrice ?? null,
    p_sort: sortParam,
    p_limit: limit,
    p_offset: offset,
    p_only_new: filters.onlyNew ?? false,
  };

  const extended = await supabase.rpc("search_catalog", {
    ...baseArgs,
    p_format: formatParam,
    p_topic: filters.topic?.trim() || null,
    p_only_purchased: filters.onlyPurchased ?? false,
  });

  if (!extended.error) {
    return asCatalogRows(extended.data);
  }

  const fallback = await supabase.rpc("search_catalog", {
    ...baseArgs,
    p_sort:
      sortParam === "best"
        ? "newest"
        : sortParam === "budget"
          ? "price_asc"
          : sortParam === "bestsellers" || sortParam === "for_you"
            ? "popular"
            : sortParam,
  });
  if (fallback.error) throw fallback.error;
  return asCatalogRows(fallback.data);
}

function enrichTaxonomy(raw: CatalogCategory[]): CatalogCategory[] {
  return raw.map((category) => {
    const def = getCategoryDefinition(category.slug);
    return {
      ...category,
      emoji: category.emoji || def?.emoji || "",
      purchase_count: Number(category.purchase_count) || 0,
      topics: Array.isArray(category.topics) ? category.topics : [],
      subcategories: (category.subcategories ?? []).map((sub) => {
        const subDef = def?.subcategories.find((item) => item.slug === sub.slug);
        return {
          ...sub,
          emoji: sub.emoji || subDef?.emoji || "",
          purchase_count: Number(sub.purchase_count) || 0,
        };
      }),
    };
  });
}

export function useCatalogPreview(enabled = true, limit = CATALOG_FILTER_THRESHOLD) {
  return useQuery({
    queryKey: ["catalog-preview", limit],
    queryFn: () => searchCatalog({}, limit, 0),
    enabled,
  });
}

export function useCatalogSearch(filters: CatalogFilters, enabled = true, limit = 48) {
  return useQuery({
    queryKey: ["catalog-search", filters, limit],
    queryFn: () => searchCatalog(filters, limit, 0),
    enabled,
  });
}

const HOME_RAIL_LIMIT = 8;

export const HOME_RAIL_MIN_ITEMS = 3;

export type CatalogScope = Pick<CatalogFilters, "categorySlug" | "subcategorySlug" | "format">;

export function useBestsellersProducts(enabled = true, scope: CatalogScope = {}) {
  return useCatalogSearch({ ...scope, sort: "bestsellers", onlyPurchased: true }, enabled, HOME_RAIL_LIMIT);
}

export function useNewProducts(enabled = true, scope: CatalogScope = {}) {
  return useCatalogSearch({ ...scope, sort: "newest", onlyNew: true }, enabled, HOME_RAIL_LIMIT);
}

export function useTopRatedProducts(enabled = true, scope: CatalogScope = {}) {
  return useCatalogSearch({ ...scope, sort: "rating" }, enabled, HOME_RAIL_LIMIT);
}

export function useForYouProducts(
  interest: CatalogInterest | null,
  enabled = true,
  format: ProductFormat = "any",
  limit = HOME_RAIL_LIMIT,
) {
  const hasInterest = Boolean(interest && (interest.topic || interest.categorySlug));
  const filters: CatalogFilters = !interest
    ? { sort: "for_you", onlyPurchased: true, format }
    : interest.topic
      ? { topic: interest.topic, sort: "for_you", onlyPurchased: true, format }
      : interest.categorySlug && interest.subcategorySlug
        ? {
            categorySlug: interest.categorySlug,
            subcategorySlug: interest.subcategorySlug,
            sort: "for_you",
            onlyPurchased: true,
            format,
          }
        : {
            categorySlug: interest.categorySlug || undefined,
            sort: "for_you",
            onlyPurchased: true,
            format,
          };

  return useCatalogSearch(filters, enabled && hasInterest, limit);
}

type CatalogPage = { offset: number; limit: number };

export function usePagedCatalog(
  filters: CatalogFilters,
  enabled: boolean,
  firstPage: number,
  nextPage: number,
) {
  return useInfiniteQuery({
    queryKey: ["catalog-paged", filters, firstPage, nextPage],
    queryFn: async ({ pageParam }) => {
      const rows = await searchCatalog(filters, pageParam.limit + 1, pageParam.offset);
      return { rows: rows.slice(0, pageParam.limit), hasMore: rows.length > pageParam.limit };
    },
    initialPageParam: { offset: 0, limit: firstPage } as CatalogPage,
    getNextPageParam: (lastPage, _pages, lastParam) =>
      lastPage.hasMore ? { offset: lastParam.offset + lastParam.limit, limit: nextPage } : undefined,
    select: (data) => data.pages.flatMap((page) => page.rows),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function usePopularProducts(enabled = true) {
  return useCatalogSearch({ sort: "popular" }, enabled, HOME_RAIL_LIMIT);
}

export function useTrendingProducts(enabled = true) {
  return useCatalogSearch({ sort: "trending" }, enabled, HOME_RAIL_LIMIT);
}

export function useCatalogTaxonomy(enabled = true, format: ProductFormat = "any") {
  const formatParam = format === "online" || format === "offline" ? format : null;
  return useQuery({
    queryKey: ["catalog-taxonomy", formatParam ?? "any"],
    queryFn: async () => {
      const result = await supabase.rpc("get_catalog_taxonomy", { p_format: formatParam });
      if (!result.error) {
        return enrichTaxonomy((result.data ?? []) as CatalogCategory[]);
      }
      const fallback = await supabase.rpc("get_catalog_taxonomy");
      if (fallback.error) throw fallback.error;
      return enrichTaxonomy((fallback.data ?? []) as CatalogCategory[]);
    },
    enabled,
  });
}

export function useCategoryPriceBounds(
  categorySlug: string,
  format: ProductFormat = "any",
  enabled = true,
) {
  const formatParam = format === "online" || format === "offline" ? format : null;
  return useQuery({
    queryKey: ["catalog-price-bounds", categorySlug, formatParam ?? "any"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_catalog_price_bounds", {
        p_category_slug: categorySlug,
        p_format: formatParam,
      });
      if (error) {
        return { minPrice: 0, maxPrice: 0, hasProducts: false };
      }
      const row = Array.isArray(data) ? data[0] : data;
      return {
        minPrice: Number(row?.min_price) || 0,
        maxPrice: Number(row?.max_price) || 0,
        hasProducts: Boolean(row?.has_products),
      };
    },
    enabled: enabled && Boolean(categorySlug),
  });
}

export function useCatalogProductsByIds(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  return useQuery({
    queryKey: ["catalog-by-ids", unique],
    queryFn: async () => {
      if (!unique.length) return [] as CatalogProduct[];
      const { data, error } = await supabase.from("public_products").select("*").in("id", unique);
      if (error) throw error;
      return asCatalogRows(data);
    },
    enabled: unique.length > 0,
  });
}
