import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Loader2, PackageSearch, Search } from "lucide-react";
import CatalogFilterRow from "@/components/marketplace/CatalogFilterRow";
import CategoryMenu from "@/components/marketplace/CategoryMenu";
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
import {
  useCatalogSearch,
  useCatalogTaxonomy,
  useNewProducts,
  useTopRatedProducts,
  usePagedCatalog,
  type CatalogSort,
} from "@/hooks/useCatalogSearch";
import { categoryLabel, visibleTaxonomy } from "@/lib/catalog";
import { profileHomePath } from "@/lib/creatorAuth";
import { cn } from "@/lib/utils";

const MarketplacePage = () => {
  const { t, language } = useLanguage();
  useHideScrollbar();
  const { status, profileType, sessionToken } = useSimpleAuth();
  const signedIn = status === "authenticated" && Boolean(sessionToken && profileType);

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  // The chosen category lives in the address, so «Смотреть все» and «Назад» come back to it.
  const [searchParams, setSearchParams] = useSearchParams();
  const categorySlug = searchParams.get("category") ?? "";
  const subcategorySlug = searchParams.get("subcategory") ?? "";
  const sort: CatalogSort = "newest";

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(id);
  }, [query]);

  const taxonomy = useCatalogTaxonomy();
  const categories = visibleTaxonomy(taxonomy.data ?? []);

  // Three views: the rails (nothing chosen), one list for a chosen category, search results.
  const isSearch = Boolean(debouncedQuery);
  const isCategory = !isSearch && Boolean(categorySlug);
  const showRails = !isSearch && !isCategory;

  const search = useCatalogSearch(
    {
      q: debouncedQuery,
      categorySlug,
      subcategorySlug,
      sort,
    },
    isSearch,
  );
  const isMobile = useIsMobile();
  const railSize = isMobile ? 3 : 8;
  const pageSize = isMobile ? 8 : 16;
  const newProducts = useNewProducts(showRails);
  const topRatedProducts = useTopRatedProducts(showRails);
  // «Все продукты»: from the first published product to the latest, a rail's worth at first.
  const allProducts = usePagedCatalog({ sort: "oldest" }, showRails, railSize, pageSize);
  // A chosen category: newest first, with no rail titles.
  const categoryProducts = usePagedCatalog(
    { categorySlug, subcategorySlug, sort: "newest" },
    isCategory,
    pageSize,
    pageSize,
  );
  // "Popular" and "Trending" rails (usePopularProducts / useTrendingProducts) come back once the
  // catalog is big enough for sales rankings to mean something — see docs/marketplace-roadmap.md.

  const visibleNewProducts = (newProducts.data ?? []).slice(0, railSize);
  const visibleTopRatedProducts = (topRatedProducts.data ?? []).slice(0, railSize);
  const allProductsList = allProducts.data?.pages.flat() ?? [];
  const categoryProductsList = categoryProducts.data?.pages.flat() ?? [];

  const products = search.data ?? [];
  const loading = showRails
    ? newProducts.isLoading || topRatedProducts.isLoading || allProducts.isLoading || taxonomy.isLoading
    : isCategory
      ? categoryProducts.isLoading || taxonomy.isLoading
      : search.isLoading || taxonomy.isLoading;

  const setScope = (category: string, subcategory: string) => {
    const next = new URLSearchParams(searchParams);
    if (category) next.set("category", category);
    else next.delete("category");
    if (subcategory) next.set("subcategory", subcategory);
    else next.delete("subcategory");
    setSearchParams(next, { replace: true });
  };

  const selectCategory = (slug: string) => setScope(categorySlug === slug ? "" : slug, "");
  const selectFromMenu = (catSlug: string, subSlug: string) => setScope(catSlug, subSlug);

  const seeAllLink = (to: string, label: string) => (
    <Link
      to={to}
      aria-label={label}
      className="inline-flex shrink-0 items-center justify-end min-h-[44px] min-w-[44px] rounded-md text-sm font-semibold text-primary transition-colors hover:text-[#E86000] focus-ring"
    >
      <span className="md:hidden">{t("seeAllMobile")}</span>
      <span className="hidden md:inline-flex md:items-center md:gap-1">
        {label}
        <ArrowRight className="h-4 w-4" />
      </span>
    </Link>
  );

  const showMore = (list: typeof allProducts) =>
    list.hasNextPage ? (
      <div className="mt-8 flex justify-center">
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          className="inline-flex h-11 items-center gap-2 rounded-full border border-[#E3E5E8] bg-white px-6 text-[15px] font-medium text-[#1F2328] transition-colors hover:border-[#FF6B00]/30 hover:bg-[#FF6B00]/10 active:bg-[#FF6B00] active:text-white focus-ring disabled:opacity-60"
        >
          {list.isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin" />}
          {t("showMore")}
        </button>
      </div>
    ) : null;

  const emptyCatalog = (
    <EmptyState
      icon={PackageSearch}
      title={t("catalogEmpty")}
      hint={t("catalogEmptyHint")}
      className="rounded-2xl border border-border py-16"
    />
  );

  // Sellers have their own home; checked after the hooks so they always run in the same order.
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

          <div className="relative mx-auto flex w-full max-w-[760px] items-center rounded-[10px] bg-[#F6F7F8]">
            <Search
              className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#9AA0A6]"
              aria-hidden
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchCatalogPlaceholder")}
              aria-label={t("searchCatalogPlaceholder")}
              className="h-[62px] min-w-0 flex-1 rounded-l-[10px] border-0 bg-transparent pl-[52px] pr-3 text-base text-[#1F2328] placeholder:text-[#9AA0A6] focus-ring"
              type="search"
              autoComplete="off"
            />
            <CategoryMenu categories={categories} onSelect={selectFromMenu} />
          </div>

          {categories.length >= 3 && (
            <div className="mx-auto mt-10 flex max-w-4xl flex-wrap justify-center gap-4">
              {categories.map((category) => {
                const active = categorySlug === category.slug;
                return (
                  <button
                    key={category.slug}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectCategory(category.slug)}
                    className={cn(
                      "inline-flex h-11 items-center gap-2 rounded-full border px-6 text-[15px] font-medium transition-colors focus-ring",
                      active
                        ? "border-[#FF6B00]/30 bg-[#FF6B00]/10 text-[#1F2328]"
                        : "border-[#E3E5E8] bg-white text-[#1F2328] hover:border-[#D0D3D8]",
                    )}
                  >
                    {category.emoji && <span aria-hidden>{category.emoji}</span>}
                    {categoryLabel(category, language)}
                  </button>
                );
              })}
            </div>
          )}

        </section>
        </PublicContainer>

        {showRails ? (
          <section className="mt-[140px] w-full px-4 sm:px-6 pb-16 space-y-[64px] md:space-y-14">
            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : (
              <>
                {visibleNewProducts.length > 0 && (
                  <div>
                    <CatalogSectionHeader
                      title={<span className="whitespace-nowrap">🆕 {t("newProductsHeading")}</span>}
                      action={seeAllLink("/new", t("newProductsSeeAll"))}
                    />
                    <CatalogGrid products={visibleNewProducts} />
                  </div>
                )}

                {visibleTopRatedProducts.length > 0 && (
                  <div>
                    <CatalogSectionHeader
                      title={<span className="whitespace-nowrap">⭐ {t("topRatedHeading")}</span>}
                      action={seeAllLink("/top-rated", t("topRatedSeeAll"))}
                    />
                    <CatalogGrid products={visibleTopRatedProducts} />
                  </div>
                )}

                {allProductsList.length > 0 ? (
                  <div>
                    <CatalogSectionHeader title={t("allCatalogProducts")} />
                    <CatalogGrid products={allProductsList} />
                    {showMore(allProducts)}
                  </div>
                ) : (
                  emptyCatalog
                )}
              </>
            )}
          </section>
        ) : (
          <section className="mt-[140px] w-full px-6 pb-16">
            {categorySlug ? (
              // The subcategories take the place of the title above the list.
              <CatalogFilterRow
                categories={categories}
                categorySlug={categorySlug}
                subcategorySlug={subcategorySlug}
                onSubcategoryChange={(slug) => setScope(categorySlug, slug)}
                className="mb-6"
              />
            ) : (
              <h2 className="mb-6 text-[26px] font-bold tracking-tight text-[#1F2328]">
                {t("allCatalogProducts")}
              </h2>
            )}

            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : isCategory ? (
              categoryProductsList.length === 0 ? (
                emptyCatalog
              ) : (
                <>
                  <CatalogGrid products={categoryProductsList} />
                  {showMore(categoryProducts)}
                </>
              )
            ) : products.length === 0 ? (
              emptyCatalog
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
        <div className="pb-20 md:pb-0">{page}</div>
      </BuyerAppShell>
    );
  }

  return page;
};
export default MarketplacePage;
