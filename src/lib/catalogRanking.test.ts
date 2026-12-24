import { describe, expect, it } from "vitest";
import {
  CATALOG_BEST_WEIGHTS,
  DEFAULT_VISIBLE_CATEGORY_SLUGS,
  computeBestScore,
  computeVisibleCategories,
  promoteCategoryToFirst,
  reorderWithSelectedFirst,
  sortByBest,
  type CatalogCategory,
} from "@/lib/catalog";
import {
  TAXONOMY_DEFINITIONS,
  groupTopicsForCategory,
  matchInterestFromSearch,
  normalizeTopicKey,
} from "@/lib/taxonomyData";

function makeCat(slug: string, sortOrder: number, purchaseCount = 0): CatalogCategory {
  return {
    id: `cat-${slug}`,
    slug,
    name_ru: slug,
    name_kk: slug,
    emoji: "📦",
    sort_order: sortOrder,
    product_count: 1,
    purchase_count: purchaseCount,
    subcategories: [],
    topics: [],
  };
}

describe("catalog taxonomy definitions", () => {
  it("contains exactly 12 approved categories with emojis", () => {
    expect(TAXONOMY_DEFINITIONS).toHaveLength(12);
    for (const cat of TAXONOMY_DEFINITIONS) {
      expect(cat.emoji.length).toBeGreaterThan(0);
    }
  });

  it("keeps group names <= 2 words and without conjunction и", () => {
    for (const cat of TAXONOMY_DEFINITIONS) {
      for (const group of cat.topicGroups) {
        const words = group.name_ru.trim().split(/\s+/);
        expect(words.length, `${cat.slug}/${group.name_ru}`).toBeLessThanOrEqual(2);
        expect(words.includes("и"), `${cat.slug}/${group.name_ru}`).toBe(false);
      }
    }
  });

  it("hides empty groups when grouping active topics", () => {
    const sections = groupTopicsForCategory(
      "memberships",
      [{ name: "🧖 Баня", normalized_name: normalizeTopicKey("Баня") }],
      "ru",
    );
    expect(sections).toHaveLength(1);
    expect(sections[0].title).toBe("Отдых");
  });

  it("includes required new topics for memberships and services", () => {
    const memberships = TAXONOMY_DEFINITIONS.find((c) => c.slug === "memberships")!;
    const memTopics = memberships.topicGroups.flatMap((g) => g.topics);
    for (const expected of ["Спортзал", "Баня", "Спа", "Красота", "Компьютерный клуб"]) {
      expect(memTopics.some((t) => t.includes(expected)), expected).toBe(true);
    }

    const services = TAXONOMY_DEFINITIONS.find((c) => c.slug === "services")!;
    const srvTopics = services.topicGroups.flatMap((g) => g.topics);
    for (const expected of ["ИИ", "Дизайн", "Видео", "Монтаж", "Музыка", "Кино"]) {
      expect(srvTopics.some((t) => t.includes(expected)), expected).toBe(true);
    }
  });
});

describe("visible categories order", () => {
  const all = TAXONOMY_DEFINITIONS.map((def, idx) => makeCat(def.slug, idx + 1, 0));

  it("uses default 4 categories when no purchases or last selection", () => {
    expect(computeVisibleCategories(all, null).map((c) => c.slug)).toEqual([
      ...DEFAULT_VISIBLE_CATEGORY_SLUGS,
    ]);
  });

  it("puts last selected category first and orders the rest by purchases", () => {
    const withSales = all.map((c) => {
      if (c.slug === "books") return { ...c, purchase_count: 20 };
      if (c.slug === "services") return { ...c, purchase_count: 15 };
      if (c.slug === "guides") return { ...c, purchase_count: 10 };
      return c;
    });
    expect(computeVisibleCategories(withSales, "templates").map((c) => c.slug)).toEqual([
      "templates",
      "books",
      "services",
      "guides",
    ]);
  });

  it("promotes category picked via More immediately to first slot", () => {
    const current = ["lessons", "courses", "memberships", "events"];
    expect(promoteCategoryToFirst(current, "books", all)).toEqual([
      "books",
      "lessons",
      "courses",
      "memberships",
    ]);
  });

  it("moves selected item to the front without duplicates", () => {
    const items = ["a", "b", "c"];
    expect(reorderWithSelectedFirst(items, "c", (x) => x)).toEqual(["c", "a", "b"]);
    expect(reorderWithSelectedFirst(items, "", (x) => x)).toEqual(["a", "b", "c"]);
  });
});

describe("best ranking formula", () => {
  it("uses Bayesian fallback C when review_count is 0", () => {
    const score = computeBestScore({ purchase_count: 0, avg_rating: 0, review_count: 0 }, 10, 4.0);
    expect(score).toBeCloseTo(CATALOG_BEST_WEIGHTS.quality * (4.0 / 5), 6);
  });

  it("puts products without purchases and reviews at the bottom and breaks ties by newer date", () => {
    const items = [
      { id: "empty-old", purchase_count: 0, avg_rating: 0, review_count: 0, created_at: "2026-01-01T00:00:00Z" },
      { id: "empty-new", purchase_count: 0, avg_rating: 0, review_count: 0, created_at: "2026-12-01T00:00:00Z" },
      { id: "active-top", purchase_count: 50, avg_rating: 4.9, review_count: 20, created_at: "2026-06-01T00:00:00Z" },
      { id: "active-low", purchase_count: 2, avg_rating: 4.2, review_count: 1, created_at: "2026-06-02T00:00:00Z" },
    ];
    expect(sortByBest(items, 4.3).map((item) => item.id)).toEqual([
      "active-top",
      "active-low",
      "empty-new",
      "empty-old",
    ]);
  });

  it("respects configurable weights", () => {
    const popularLowRated = { id: "pop", purchase_count: 100, avg_rating: 2.0, review_count: 50, created_at: "2026-01-01T00:00:00Z" };
    const nicheHighRated = { id: "qual", purchase_count: 1, avg_rating: 5.0, review_count: 50, created_at: "2026-01-01T00:00:00Z" };
    const byQuality = sortByBest([popularLowRated, nicheHighRated], 4.0, {
      popularity: 0.1,
      quality: 0.9,
      bayesianM: 5,
    });
    expect(byQuality[0].id).toBe("qual");
  });
});

describe("matchInterestFromSearch", () => {
  it("matches topic names across languages", () => {
    const categories = [
      {
        slug: "lessons",
        name_ru: "Уроки",
        name_kk: "Сабақтар",
        subcategories: [],
        topics: [{ name: "🇬🇧 Английский", normalized_name: "английский" }],
      },
    ];
    expect(matchInterestFromSearch("английский", categories)).toEqual({
      categorySlug: "lessons",
      subcategorySlug: null,
      topic: "🇬🇧 Английский",
    });
    expect(matchInterestFromSearch("English", categories)).toEqual({
      categorySlug: "lessons",
      subcategorySlug: null,
      topic: "🇬🇧 Английский",
    });
  });
});
