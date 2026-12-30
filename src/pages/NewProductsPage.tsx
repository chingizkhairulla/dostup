import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Loader2, PackageSearch } from "lucide-react";
import EmptyState from "@/components/ui/empty-state";
import CatalogGrid from "@/components/marketplace/CatalogGrid";
import CatalogSectionHeader from "@/components/marketplace/CatalogSectionHeader";
import ShowMoreButton from "@/components/marketplace/ShowMoreButton";
import BuyerAppShell from "@/components/layout/BuyerAppShell";
import BuyerMobileNav from "@/components/layout/BuyerMobileNav";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { useCatalogPreferences } from "@/hooks/useCatalogPreferences";
import { usePagedCatalog } from "@/hooks/useCatalogSearch";
import { useIsMobile } from "@/hooks/use-mobile";
import { useHideScrollbar } from "@/hooks/useHideScrollbar";
import { cn } from "@/lib/utils";

type CollectionMode = "newest" | "rating" | "oldest" | "bestsellers" | "for_you";

interface NewProductsPageProps {
  sort?: CollectionMode;
}

const NewProductsPage = ({ sort: propSort }: NewProductsPageProps) => {
  const { t } = useLanguage();
  const location = useLocation();
  const { status, profileType, sessionToken } = useSimpleAuth();
  const { prefs } = useCatalogPreferences();
  const signedIn = status === "authenticated" && Boolean(sessionToken && profileType);

  useHideScrollbar();

  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 0);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const searchParams = new URLSearchParams(location.search);
  const querySort = searchParams.get("sort");

  const effectiveSort: CollectionMode =
    propSort ??
    (querySort === "rating" || location.pathname === "/top-rated"
      ? "rating"
      : location.pathname === "/bestsellers"
        ? "bestsellers"
        : location.pathname === "/for-you"
          ? "for_you"
          : location.pathname === "/all"
            ? "oldest"
            : "newest");

  const isTopRated = effectiveSort === "rating";
  const isBestsellers = effectiveSort === "bestsellers";
  const isForYou = effectiveSort === "for_you";
  const isAll = effectiveSort === "oldest";

  const scope = {
    categorySlug: searchParams.get("category") ?? "",
    subcategorySlug: searchParams.get("subcategory") ?? "",
    format: prefs.format,
  };

  const interest = prefs.lastInterest;
  const forYouFilters = interest?.topic
    ? { topic: interest.topic, format: prefs.format, sort: "for_you" as const, onlyPurchased: true }
    : interest?.categorySlug && interest?.subcategorySlug
      ? {
          categorySlug: interest.categorySlug,
          subcategorySlug: interest.subcategorySlug,
          format: prefs.format,
          sort: "for_you" as const,
          onlyPurchased: true,
        }
      : {
          categorySlug: interest?.categorySlug || undefined,
          format: prefs.format,
          sort: "for_you" as const,
          onlyPurchased: true,
        };

  const pageSize = useIsMobile() ? 8 : 16;
  const search = usePagedCatalog(
    isForYou
      ? forYouFilters
      : isBestsellers
        ? { ...scope, sort: "bestsellers", onlyPurchased: true }
        : isTopRated
          ? { ...scope, sort: "rating" }
          : isAll
            ? { ...scope, sort: "oldest" }
            : { ...scope, sort: "newest", onlyNew: true },
    true,
    pageSize,
    pageSize,
  );
  const products = search.data ?? [];

  const emptyMessage = isBestsellers
    ? t("emptyBestsellers")
    : isTopRated
      ? t("emptyTopRated")
      : isAll
        ? t("emptyAllProducts")
        : t("emptyNewProducts");

  const page = (
    <div className="flex min-h-screen flex-col bg-background no-scrollbar">
      <div
        className={cn(
          "sticky top-0 z-20 bg-background transition-colors",
          "pt-[env(safe-area-inset-top)]",
          isScrolled ? "border-b border-border" : "border-b border-transparent",
        )}
      >
        <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 py-4">
          <div className="flex items-center gap-2">
            <Link
              to={`/${location.search}`}
              onClick={(e) => {
                if (window.history.state && window.history.state.idx > 0) {
                  e.preventDefault();
                  window.history.back();
                }
              }}
              aria-label={t("back")}
              title={t("back")}
              className="-ml-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-ring"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <CatalogSectionHeader
              as="h1"
              title={
                isForYou ? (
                  <>💫 {t("forYouHeading")}</>
                ) : isBestsellers ? (
                  <>🔥 {t("bestsellersHeading")}</>
                ) : isTopRated ? (
                  <>
                    ⭐{" "}
                    <span className="md:hidden">{t("allTopRatedProductsTitleShort")}</span>
                    <span className="hidden md:inline">{t("allTopRatedProductsTitle")}</span>
                  </>
                ) : isAll ? (
                  <>🗃️ {t("allCatalogProducts")}</>
                ) : (
                  <>🆕 {t("allNewProductsTitle")}</>
                )
              }
              className="mb-0 min-w-0 items-center"
              titleClassName="text-[20px] md:text-[26px] font-bold tracking-tight text-[#1F2328] leading-snug"
            />
          </div>
        </div>
      </div>

      <main className="flex flex-1 flex-col pb-0 pt-0 md:pb-16">
        <section className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 pb-16 pt-4 sm:pt-6">
          {search.isLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : products.length === 0 ? (
            <EmptyState
              icon={PackageSearch}
              title={emptyMessage}
              hint={t("catalogEmptyHint")}
              className="rounded-2xl border border-border py-16"
            />
          ) : (
            <>
              <CatalogGrid products={products} />
              <ShowMoreButton list={search} />
            </>
          )}
        </section>
      </main>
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

export default NewProductsPage;
