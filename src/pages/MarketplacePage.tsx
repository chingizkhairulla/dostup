import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Loader2, PackageSearch, Search } from "lucide-react";
import ShowMoreButton from "@/components/marketplace/ShowMoreButton";
import CatalogFilterRow from "@/components/marketplace/CatalogFilterRow";
import CategoryMenu from "@/components/marketplace/CategoryMenu";
import FormatSelector from "@/components/marketplace/FormatSelector";
import CatalogGrid from "@/components/marketplace/CatalogGrid";
import MarketplaceHeader from "@/components/marketplace/MarketplaceHeader";
import PublicContainer from "@/components/marketplace/PublicContainer";
import CatalogSectionHeader from "@/components/marketplace/CatalogSectionHeader";
import EmptyState from "@/components/ui/empty-state";
import BuyerAppShell from "@/components/layout/BuyerAppShell";
import BuyerMobileNav from "@/components/layout/BuyerMobileNav";
import PublicFooter from "@/components/layout/PublicFooter";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { useHideScrollbar } from "@/hooks/useHideScrollbar";
import { useCatalogPreferences } from "@/hooks/useCatalogPreferences";
import {
  useBestsellersProducts,
  useCatalogSearch,
  useCatalogTaxonomy,
  useCategoryPriceBounds,
  useForYouProducts,
  useNewProducts,
  usePagedCatalog,
  useTopRatedProducts,
} from "@/hooks/useCatalogSearch";
import {
  categoryLabel,
  computeVisibleCategories,
  promoteCategoryToFirst,
  resolveTopicForSubcategory,
  VISIBLE_CATEGORY_COUNT,
  type CatalogProduct,
} from "@/lib/catalog";
import { profileHomePath } from "@/lib/creatorAuth";
import { matchInterestFromSearch } from "@/lib/taxonomyData";
import { cn } from "@/lib/utils";

const EMPTY_PRODUCTS: CatalogProduct[] = [];

const MarketplacePage = () => {
  const { t, language } = useLanguage();
  useHideScrollbar();
  const { status, profileType, sessionToken } = useSimpleAuth();
  const signedIn = status === "authenticated" && Boolean(sessionToken && profileType);
  const {
    prefs,
    loadedRemote,
    setLastCategorySlug,
    setFormat,
    setSort,
    recordInterest,
  } = useCatalogPreferences();

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const categorySlug = searchParams.get("category") ?? "";
  const subcategorySlug = searchParams.get("subcategory") ?? "";
  const topic = searchParams.get("topic") ?? "";

  const [priceMin, setPriceMin] = useState<number | null>(null);
  const [priceMax, setPriceMax] = useState<number | null>(null);
  const [pinnedSlugs, setPinnedSlugs] = useState<string[] | null>(null);
  const lastRemoteAppliedRef = useRef(false);
  const userInteractedRef = useRef(false);
  const lastCategoryRef = useRef(categorySlug);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(id);
  }, [query]);

  useEffect(() => {
    if (lastCategoryRef.current !== categorySlug) {
      setPriceMin(null);
      setPriceMax(null);
      lastCategoryRef.current = categorySlug;
    }
  }, [categorySlug]);

  const taxonomy = useCatalogTaxonomy(true, prefs.format);
  const categories = taxonomy.data ?? [];

  useEffect(() => {
    if (categories.length === 0) return;
    if (pinnedSlugs === null) {
      const initial = computeVisibleCategories(
        categories,
        categorySlug || prefs.lastCategorySlug,
        VISIBLE_CATEGORY_COUNT,
      );
      setPinnedSlugs(initial.map((cat) => cat.slug));
      return;
    }
    if (loadedRemote && !lastRemoteAppliedRef.current) {
      lastRemoteAppliedRef.current = true;
      if (!userInteractedRef.current) {
        const updated = computeVisibleCategories(
          categories,
          categorySlug || prefs.lastCategorySlug,
          VISIBLE_CATEGORY_COUNT,
        );
        setPinnedSlugs(updated.map((cat) => cat.slug));
      }
    }
  }, [categories, pinnedSlugs, loadedRemote, prefs.lastCategorySlug, categorySlug]);

  const visibleCategories = useMemo(() => {
    if (categories.length === 0) return [];
    if (!pinnedSlugs) {
      return computeVisibleCategories(categories, categorySlug || prefs.lastCategorySlug, VISIBLE_CATEGORY_COUNT);
    }
    const bySlug = new Map(categories.map((cat) => [cat.slug, cat]));
    const resolved = pinnedSlugs.map((slug) => bySlug.get(slug)).filter((cat): cat is NonNullable<typeof cat> => Boolean(cat));
    if (resolved.length < Math.min(VISIBLE_CATEGORY_COUNT, categories.length)) {
      return computeVisibleCategories(categories, categorySlug || prefs.lastCategorySlug, VISIBLE_CATEGORY_COUNT);
    }
    return resolved;
  }, [categories, pinnedSlugs, categorySlug, prefs.lastCategorySlug]);

  useEffect(() => {
    if (!debouncedQuery || categories.length === 0) return;
    const matched = matchInterestFromSearch(debouncedQuery, categories);
    if (matched) {
      recordInterest(matched);
    }
  }, [debouncedQuery, categories, recordInterest]);

  const isSearch = Boolean(debouncedQuery);
  const isCategory = !isSearch && Boolean(categorySlug);
  const showRails = !isSearch && !isCategory;

  const isMobile = useIsMobile();
  const railSize = isMobile ? 3 : 8;
  const pageSize = isMobile ? 8 : 16;

  const priceBounds = useCategoryPriceBounds(categorySlug, prefs.format, isCategory);
  const minBound = priceBounds.data?.minPrice ?? 0;
  const maxBound = priceBounds.data?.maxPrice ?? 0;
  const hasPriceProducts = priceBounds.data?.hasProducts ?? false;

  const search = useCatalogSearch(
    {
      q: debouncedQuery,
      categorySlug,
      subcategorySlug,
      topic,
      format: prefs.format,
      sort: prefs.sort,
    },
    isSearch,
  );

  const scope = { format: prefs.format };
  const forYouProducts = useForYouProducts(prefs.lastInterest, showRails, prefs.format, railSize);
  const bestsellersProducts = useBestsellersProducts(showRails, scope);
  const newProducts = useNewProducts(showRails, scope);
  const topRatedProducts = useTopRatedProducts(showRails, scope);
  const allProducts = useCatalogSearch({ ...scope, sort: "oldest" }, showRails, railSize);

  const categoryProducts = usePagedCatalog(
    {
      categorySlug,
      subcategorySlug,
      topic,
      format: prefs.format,
      minPrice: priceMin,
      maxPrice: priceMax,
      sort: prefs.sort,
    },
    isCategory,
    pageSize,
    pageSize,
  );

  const hasForYouInterest = Boolean(prefs.lastInterest && (prefs.lastInterest.topic || prefs.lastInterest.categorySlug));
  const visibleForYou = (forYouProducts.data ?? []).slice(0, railSize);
  const visibleBestsellers = (bestsellersProducts.data ?? []).slice(0, railSize);
  const visibleNewProducts = (newProducts.data ?? []).slice(0, railSize);
  const visibleTopRatedProducts = (topRatedProducts.data ?? []).slice(0, railSize);
  const allProductsList = allProducts.data ?? [];
  const categoryProductsList = categoryProducts.data ?? EMPTY_PRODUCTS;
  const products = search.data ?? [];
  const categoryFilterKey = `${categorySlug}:${subcategorySlug}:${topic}`;
  const categoryViewKey = `${categoryFilterKey}:${categoryProductsList.length === 0 ? "empty" : "list"}`;
  const [displayedCategoryView, setDisplayedCategoryView] = useState<{
    key: string;
    filterKey: string;
    products: CatalogProduct[];
  } | null>(null);
  const [viewPhase, setViewPhase] = useState<"visible" | "exiting">("visible");
  const exitTimerRef = useRef<number | null>(null);
  const exitStartedAtRef = useRef<number | null>(null);
  const enterRafRef = useRef<number | null>(null);
  const enterRafInnerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearTimers = () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      if (enterRafRef.current !== null) {
        window.cancelAnimationFrame(enterRafRef.current);
        enterRafRef.current = null;
      }
      if (enterRafInnerRef.current !== null) {
        window.cancelAnimationFrame(enterRafInnerRef.current);
        enterRafInnerRef.current = null;
      }
    };

    const scheduleEnter = () => {
      enterRafRef.current = window.requestAnimationFrame(() => {
        enterRafRef.current = null;
        enterRafInnerRef.current = window.requestAnimationFrame(() => {
          enterRafInnerRef.current = null;
          setViewPhase("visible");
        });
      });
    };

    clearTimers();

    if (!isCategory) {
      exitStartedAtRef.current = null;
      setDisplayedCategoryView(null);
      setViewPhase("visible");
      return clearTimers;
    }

    if (categoryProducts.isLoading && !categoryProducts.isPlaceholderData) {
      return clearTimers;
    }

    if (!displayedCategoryView) {
      if (!categoryProducts.isPlaceholderData) {
        exitStartedAtRef.current = null;
        setDisplayedCategoryView({
          key: categoryViewKey,
          filterKey: categoryFilterKey,
          products: categoryProductsList,
        });
        setViewPhase("visible");
      }
      return clearTimers;
    }

    if (categoryProducts.isPlaceholderData) {
      if (displayedCategoryView.filterKey !== categoryFilterKey) {
        if (exitStartedAtRef.current === null) {
          exitStartedAtRef.current = Date.now();
        }
        setViewPhase("exiting");
      }
      return clearTimers;
    }

    if (displayedCategoryView.key === categoryViewKey) {
      exitStartedAtRef.current = null;
      if (displayedCategoryView.products !== categoryProductsList) {
        setDisplayedCategoryView({
          key: categoryViewKey,
          filterKey: categoryFilterKey,
          products: categoryProductsList,
        });
      }
      if (viewPhase !== "visible") {
        scheduleEnter();
      }
      return clearTimers;
    }

    if (exitStartedAtRef.current === null) {
      exitStartedAtRef.current = Date.now();
    }
    setViewPhase("exiting");
    const elapsed = Date.now() - exitStartedAtRef.current;
    const remaining = Math.max(0, 180 - elapsed);

    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      exitStartedAtRef.current = null;
      setDisplayedCategoryView({
        key: categoryViewKey,
        filterKey: categoryFilterKey,
        products: categoryProductsList,
      });
    }, remaining);

    return clearTimers;
  }, [
    isCategory,
    categoryProducts.isLoading,
    categoryProducts.isPlaceholderData,
    categoryProductsList,
    categoryFilterKey,
    categoryViewKey,
    displayedCategoryView,
    viewPhase,
  ]);

  const activeCategoryProducts = displayedCategoryView?.products ?? categoryProductsList;

  const loading = showRails
    ? bestsellersProducts.isLoading ||
      newProducts.isLoading ||
      topRatedProducts.isLoading ||
      allProducts.isLoading ||
      taxonomy.isLoading
    : isCategory
      ? (categoryProducts.isLoading && !categoryProducts.isPlaceholderData) || taxonomy.isLoading
      : search.isLoading || taxonomy.isLoading;

  const setScope = (category: string, subcategory: string, nextTopic = "") => {
    const next = new URLSearchParams(searchParams);
    if (category) next.set("category", category);
    else next.delete("category");
    if (subcategory) next.set("subcategory", subcategory);
    else next.delete("subcategory");
    if (nextTopic) next.set("topic", nextTopic);
    else next.delete("topic");
    setSearchParams(next, { replace: true });
  };

  const selectVisibleCategory = (slug: string) => {
    userInteractedRef.current = true;
    if (categorySlug === slug) {
      setPriceMin(null);
      setPriceMax(null);
      setScope("", "", "");
      return;
    }
    setPriceMin(null);
    setPriceMax(null);
    setLastCategorySlug(slug);
    recordInterest({ categorySlug: slug, subcategorySlug: null, topic: null });
    setScope(slug, "", "");
  };

  const selectFromMoreMenu = (catSlug: string, subSlug: string, nextTopic: string) => {
    userInteractedRef.current = true;
    if (catSlug !== categorySlug) {
      setPriceMin(null);
      setPriceMax(null);
    }
    if (catSlug) {
      setLastCategorySlug(catSlug);
      setPinnedSlugs((prev) => {
        const current = prev ?? visibleCategories.map((c) => c.slug);
        return promoteCategoryToFirst(current, catSlug, categories, VISIBLE_CATEGORY_COUNT);
      });
      recordInterest({
        categorySlug: catSlug,
        subcategorySlug: subSlug || null,
        topic: nextTopic || null,
      });
    }
    setScope(catSlug, subSlug, nextTopic);
  };

  const handleSubcategoryChange = (nextSubSlug: string) => {
    const currentCategory = categories.find((item) => item.slug === categorySlug);
    const nextTopic = resolveTopicForSubcategory(currentCategory, nextSubSlug, topic);
    setScope(categorySlug, nextSubSlug, nextTopic);
    if (nextSubSlug || nextTopic) {
      recordInterest({
        categorySlug: categorySlug || null,
        subcategorySlug: nextSubSlug || null,
        topic: nextTopic || null,
      });
    } else if (categorySlug) {
      recordInterest({ categorySlug, subcategorySlug: null, topic: null });
    }
  };

  const handleTopicChange = (nextTopic: string) => {
    setScope(categorySlug, subcategorySlug, nextTopic);
    recordInterest({
      categorySlug: categorySlug || null,
      subcategorySlug: subcategorySlug || null,
      topic: nextTopic || null,
    });
  };

  const handlePriceChange = (nextMin: number | null, nextMax: number | null) => {
    setPriceMin(nextMin);
    setPriceMax(nextMax);
  };

  const railTitle = (to: string, label: string) => (
    <Link
      to={to}
      className="inline-block origin-left whitespace-nowrap rounded-md transition-transform hover:scale-[1.03] focus-ring"
    >
      {label}
    </Link>
  );

  const emptySearchState = (
    <EmptyState
      icon={PackageSearch}
      title={t("catalogNothingFound")}
      hint={t("catalogEmptyHint")}
      className="rounded-2xl border border-border py-16"
    />
  );

  if (signedIn && profileType !== "buyer") {
    return <Navigate to={profileHomePath(profileType)} replace />;
  }

  const page = (
    <div className="flex min-h-screen flex-col bg-background no-scrollbar">
      <MarketplaceHeader />
      <main className="flex flex-1 flex-col pb-0 pt-0 md:pb-16">
        <PublicContainer>
          <section className="text-center">
            <h1 className="hero-headline mx-auto pt-20 pb-14">
              {t("marketplaceHeadline")}
            </h1>

            <div className="relative mx-auto flex w-full max-w-[760px] items-center rounded-[10px] border border-transparent bg-[#F6F7F8] transition-colors focus-within:border-[#FF6B00] focus-within:ring-1 focus-within:ring-[#FF6B00]">
              <Search
                className="pointer-events-none absolute left-3.5 sm:left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#9AA0A6]"
                aria-hidden
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("searchCatalogPlaceholder")}
                aria-label={t("searchCatalogPlaceholder")}
                className="h-[62px] min-w-0 flex-1 rounded-l-[10px] border-0 bg-transparent pl-10 pr-2 sm:pl-[52px] sm:pr-3 text-base text-[#1F2328] outline-none placeholder:text-[#9AA0A6] focus-visible:outline-none"
                type="search"
                autoComplete="off"
              />
              <FormatSelector value={prefs.format} onChange={setFormat} />
            </div>

            {visibleCategories.length > 0 && (
              <div className="mx-auto mt-10 flex max-w-4xl flex-wrap justify-center gap-3 sm:gap-4">
                {visibleCategories.map((category) => {
                  const active = categorySlug === category.slug;
                  return (
                    <button
                      key={category.slug}
                      type="button"
                      aria-pressed={active}
                      onClick={() => selectVisibleCategory(category.slug)}
                      className={cn(
                        "inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full border px-5 sm:px-6 text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
                        active
                          ? "border-[#FF6B00]/30 bg-[#FFF0E6] text-[#FF6B00]"
                          : "border-[#E3E5E8] bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                      )}
                    >
                      {category.emoji && <span aria-hidden>{category.emoji}</span>}
                      <span>{categoryLabel(category, language)}</span>
                    </button>
                  );
                })}
                <CategoryMenu
                  categories={categories}
                  selectedCategorySlug={categorySlug}
                  selectedSubcategorySlug={subcategorySlug}
                  selectedTopic={topic}
                  onSelect={selectFromMoreMenu}
                />
              </div>
            )}
          </section>
        </PublicContainer>

        {showRails ? (
          <section className="mx-auto mt-[140px] w-full max-w-[1600px] px-4 sm:px-6 pb-16 space-y-[64px] md:space-y-14">
            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : (
              <>
                {hasForYouInterest && visibleForYou.length > 0 && (
                  <div data-testid="rail-for-you">
                    <CatalogSectionHeader
                      title={railTitle("/for-you", `💫 ${t("forYouHeading")}`)}
                    />
                    <CatalogGrid products={visibleForYou} />
                  </div>
                )}

                <div data-testid="rail-bestsellers">
                  <CatalogSectionHeader
                    title={railTitle("/bestsellers", `🔥 ${t("bestsellersHeading")}`)}
                  />
                  {visibleBestsellers.length > 0 ? (
                    <CatalogGrid products={visibleBestsellers} />
                  ) : (
                    <p className="py-8 text-center text-sm text-[#6B7280]">{t("emptyBestsellers")}</p>
                  )}
                </div>

                <div data-testid="rail-new">
                  <CatalogSectionHeader
                    title={railTitle("/new", `🆕 ${t("newProductsHeading")}`)}
                  />
                  {visibleNewProducts.length > 0 ? (
                    <CatalogGrid products={visibleNewProducts} />
                  ) : (
                    <p className="py-8 text-center text-sm text-[#6B7280]">{t("emptyNewProducts")}</p>
                  )}
                </div>

                <div data-testid="rail-top-rated">
                  <CatalogSectionHeader
                    title={railTitle("/top-rated", `⭐ ${t("topRatedHeading")}`)}
                  />
                  {visibleTopRatedProducts.length > 0 ? (
                    <CatalogGrid products={visibleTopRatedProducts} />
                  ) : (
                    <p className="py-8 text-center text-sm text-[#6B7280]">{t("emptyTopRated")}</p>
                  )}
                </div>

                <div data-testid="rail-all">
                  <CatalogSectionHeader
                    title={railTitle("/all", `🗃️ ${t("allCatalogProducts")}`)}
                  />
                  {allProductsList.length > 0 ? (
                    <CatalogGrid products={allProductsList} />
                  ) : (
                    <p className="py-8 text-center text-sm text-[#6B7280]">{t("emptyAllProducts")}</p>
                  )}
                </div>
              </>
            )}
          </section>
        ) : (
          <section className="mx-auto mt-[140px] w-full max-w-[1600px] px-4 sm:px-6 pb-16">
            {categorySlug ? (
              <CatalogFilterRow
                categories={categories}
                categorySlug={categorySlug}
                subcategorySlug={subcategorySlug}
                topic={topic}
                sort={prefs.sort}
                minBound={minBound}
                maxBound={maxBound}
                hasPriceProducts={hasPriceProducts}
                minPrice={priceMin}
                maxPrice={priceMax}
                onSubcategoryChange={handleSubcategoryChange}
                onTopicChange={handleTopicChange}
                onSortChange={setSort}
                onPriceChange={handlePriceChange}
                className="mb-6"
              />
            ) : (
              <h2 className="mb-6 text-center text-[26px] font-bold tracking-tight text-[#1F2328]">
                {`🗃️ ${t("allCatalogProducts")}`}
              </h2>
            )}

            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : isCategory ? (
              <div
                className={cn(
                  "transform-gpu transition-[opacity,transform] duration-200 ease-out will-change-[opacity,transform] motion-reduce:transition-none",
                  viewPhase === "exiting"
                    ? "pointer-events-none translate-y-2 opacity-0"
                    : categoryProducts.isFetching && categoryProducts.isPlaceholderData
                      ? "translate-y-0 opacity-60"
                      : "translate-y-0 opacity-100",
                )}
              >
                {activeCategoryProducts.length === 0 ? (
                  <p className="py-16 text-center text-lg font-medium text-[#6B7280]">{t("catalogNothingFound")}</p>
                ) : (
                  <>
                    <CatalogGrid products={activeCategoryProducts} />
                    <ShowMoreButton list={categoryProducts} />
                  </>
                )}
              </div>
            ) : products.length === 0 ? (
              emptySearchState
            ) : (
              <CatalogGrid products={products} />
            )}
          </section>
        )}
      </main>

      <PublicFooter />
    </div>
  );

  if (signedIn) {
    return (
      <BuyerAppShell
        activeSection="search"
        mobileNav={
          profileType === "buyer" ? (
            <BuyerMobileNav activeTab="search" />
          ) : undefined
        }
      >
        <div className="pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">{page}</div>
      </BuyerAppShell>
    );
  }

  return page;
};

export default MarketplacePage;
