import type { CatalogInterest, CatalogPreferences, CatalogSortMode, ProductFormat } from "./catalog";

const STORAGE_KEY = "dostup_catalog_prefs_v1";

export const DEFAULT_CATALOG_PREFS: CatalogPreferences = {
  lastCategorySlug: null,
  format: "any",
  sort: "best",
  lastInterest: null,
};

export function normalizeCatalogFormat(value: unknown): ProductFormat {
  return value === "online" || value === "offline" ? value : "any";
}

export function normalizeCatalogSort(value: unknown): CatalogSortMode {
  return value === "budget" ? "budget" : "best";
}

export function normalizeCatalogInterest(value: unknown): CatalogInterest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const categorySlug = typeof raw.categorySlug === "string" && raw.categorySlug.trim() ? raw.categorySlug.trim() : null;
  const subcategorySlug = typeof raw.subcategorySlug === "string" && raw.subcategorySlug.trim() ? raw.subcategorySlug.trim() : null;
  const topic = typeof raw.topic === "string" && raw.topic.trim() ? raw.topic.trim() : null;
  if (!categorySlug && !subcategorySlug && !topic) return null;
  return { categorySlug, subcategorySlug, topic };
}

export function readLocalCatalogPrefs(): CatalogPreferences {
  if (typeof window === "undefined") return { ...DEFAULT_CATALOG_PREFS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CATALOG_PREFS };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      lastCategorySlug:
        typeof parsed.lastCategorySlug === "string" && parsed.lastCategorySlug.trim()
          ? parsed.lastCategorySlug.trim()
          : null,
      format: normalizeCatalogFormat(parsed.format),
      sort: normalizeCatalogSort(parsed.sort),
      lastInterest: normalizeCatalogInterest(parsed.lastInterest),
    };
  } catch {
    return { ...DEFAULT_CATALOG_PREFS };
  }
}

export function writeLocalCatalogPrefs(prefs: CatalogPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    return;
  }
}
