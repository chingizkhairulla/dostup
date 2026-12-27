import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import CatalogFiltersPanel from "@/components/marketplace/CatalogFiltersPanel";
import SubcategoryModal from "@/components/marketplace/SubcategoryModal";
import TopicModal from "@/components/marketplace/TopicModal";
import { useLanguage } from "@/contexts/LanguageContext";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  getActiveTopicsForScope,
  reorderWithSelectedFirst,
  subcategoryEmoji,
  subcategoryLabel,
  type CatalogCategory,
  type CatalogSortMode,
} from "@/lib/catalog";
import { localizeTopicLabel, normalizeTopicKey } from "@/lib/taxonomyData";
import { cn } from "@/lib/utils";

type CatalogFilterRowProps = {
  categories: CatalogCategory[];
  categorySlug: string;
  subcategorySlug: string;
  topic: string;
  sort: CatalogSortMode;
  minBound: number;
  maxBound: number;
  hasPriceProducts: boolean;
  minPrice: number | null;
  maxPrice: number | null;
  onSubcategoryChange: (slug: string) => void;
  onTopicChange: (topic: string) => void;
  onSortChange: (sort: CatalogSortMode) => void;
  onPriceChange: (minPrice: number | null, maxPrice: number | null) => void;
  className?: string;
};

const RESIZE_SETTLE_MS = 250;

function useIsOverflowing(ref: React.RefObject<HTMLElement | null>, depKey: string) {
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) {
      setOverflowing(false);
      return;
    }
    let settleTimer: number | undefined;
    const isOverflowing = () => el.scrollWidth > el.clientWidth + 1;
    const measure = () => {
      window.clearTimeout(settleTimer);
      if (!isOverflowing()) {
        setOverflowing(false);
        return;
      }
      settleTimer = window.setTimeout(() => setOverflowing(isOverflowing()), RESIZE_SETTLE_MS);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return () => window.clearTimeout(settleTimer);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(settleTimer);
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref, depKey]);

  return overflowing;
}

const CatalogFilterRow = ({
  categories,
  categorySlug,
  subcategorySlug,
  topic,
  sort,
  minBound,
  maxBound,
  hasPriceProducts,
  minPrice,
  maxPrice,
  onSubcategoryChange,
  onTopicChange,
  onSortChange,
  onPriceChange,
  className,
}: CatalogFilterRowProps) => {
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [topicModalOpen, setTopicModalOpen] = useState(false);
  const [hideFilterLabel, setHideFilterLabel] = useState(false);

  const subScrollRef = useRef<HTMLDivElement | null>(null);
  const topicScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileRowRef = useRef<HTMLDivElement | null>(null);

  const category = categories.find((item) => item.slug === categorySlug);

  const subcategories = useMemo(
    () => category?.subcategories ?? [],
    [category?.subcategories],
  );

  const activeTopics = useMemo(
    () => getActiveTopicsForScope(category, subcategorySlug),
    [category, subcategorySlug],
  );

  const hasSubcategories = subcategories.length > 0;
  const hasTopics = activeTopics.length > 0;
  const [renderTopics, setRenderTopics] = useState(hasTopics);
  const [topicsExpanded, setTopicsExpanded] = useState(hasTopics);

  const subOverflow = useIsOverflowing(subScrollRef, `${categorySlug}:${subcategories.length}:${subcategorySlug}:${language}:${isMobile}:${hasTopics}`);
  const topicOverflow = useIsOverflowing(topicScrollRef, `${categorySlug}:${activeTopics.length}:${topic}:${subcategorySlug}:${language}:${isMobile}:${topicsExpanded}`);
  const showTopicDropdown = topicsExpanded && topicOverflow;

  const orderedSubcategories = useMemo(
    () => (subOverflow ? reorderWithSelectedFirst(subcategories, subcategorySlug, (sub) => sub.slug) : subcategories),
    [subOverflow, subcategories, subcategorySlug],
  );

  const orderedTopics = useMemo(
    () => (topicOverflow ? reorderWithSelectedFirst(activeTopics, topic, (item) => item.name) : activeTopics),
    [topicOverflow, activeTopics, topic],
  );

  const [lastTopics, setLastTopics] = useState(orderedTopics);

  useEffect(() => {
    if (hasTopics) {
      setLastTopics(orderedTopics);
      setRenderTopics(true);
      const id = window.requestAnimationFrame(() => setTopicsExpanded(true));
      return () => window.cancelAnimationFrame(id);
    }
    setTopicsExpanded(false);
    const timer = window.setTimeout(() => setRenderTopics(false), 250);
    return () => window.clearTimeout(timer);
  }, [hasTopics, orderedTopics]);

  const displayedTopics = hasTopics ? orderedTopics : lastTopics;
  const selectedSub = hasSubcategories
    ? subcategories.find((sub) => sub.slug === subcategorySlug)
    : undefined;

  useEffect(() => {
    const el = subScrollRef.current;
    if (el && typeof el.scrollTo === "function") {
      el.scrollTo({ left: 0, behavior: "smooth" });
    }
  }, [subcategorySlug]);

  useEffect(() => {
    const el = topicScrollRef.current;
    if (el && typeof el.scrollTo === "function") {
      el.scrollTo({ left: 0, behavior: "smooth" });
    }
  }, [topic]);
  const selectedTopicItem = hasTopics
    ? orderedTopics.find((item) => normalizeTopicKey(item.name) === normalizeTopicKey(topic) && normalizeTopicKey(topic) !== "")
    : undefined;

  useEffect(() => {
    if (!isMobile) {
      setHideFilterLabel(false);
      return;
    }
    let rafOuter: number | null = null;
    let rafInner: number | null = null;
    const cancelRafs = () => {
      if (rafOuter !== null) {
        window.cancelAnimationFrame(rafOuter);
        rafOuter = null;
      }
      if (rafInner !== null) {
        window.cancelAnimationFrame(rafInner);
        rafInner = null;
      }
    };
    const measure = () => {
      cancelRafs();
      setHideFilterLabel(false);
      rafOuter = window.requestAnimationFrame(() => {
        rafOuter = null;
        rafInner = window.requestAnimationFrame(() => {
          rafInner = null;
          const row = mobileRowRef.current;
          if (!row) return;
          const labels = Array.from(row.querySelectorAll<HTMLElement>("[data-mobile-filter-label]"));
          const labelTruncated = labels.some((el) => el.scrollWidth > el.clientWidth + 1);
          setHideFilterLabel(row.scrollWidth > row.clientWidth + 1 || labelTruncated);
        });
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      cancelRafs();
      window.removeEventListener("resize", measure);
    };
  }, [isMobile, selectedSub, selectedTopicItem, hasSubcategories, hasTopics, language]);

  if (!category) return null;

  const filtersControl = (
    <CatalogFiltersPanel
      sort={sort}
      onSortChange={onSortChange}
      minBound={minBound}
      maxBound={maxBound}
      hasProducts={hasPriceProducts}
      minPrice={minPrice}
      maxPrice={maxPrice}
      onPriceChange={onPriceChange}
      hideLabelOnMobile={isMobile && hideFilterLabel}
    />
  );

  if (isMobile) {
    const subButtonLabel = selectedSub
      ? `${subcategoryEmoji(selectedSub, category.slug) ? `${subcategoryEmoji(selectedSub, category.slug)} ` : ""}${subcategoryLabel(selectedSub, language)}`
      : t("catalogSubcategoryLabel");

    const topicButtonLabel = selectedTopicItem
      ? localizeTopicLabel(selectedTopicItem.name, language).full
      : t("catalogTopicLabel");

    return (
      <div className={className}>
        <div
          ref={mobileRowRef}
          className="flex w-full items-center justify-start gap-2"
        >
          {hasSubcategories && (
            <button
              type="button"
              onClick={() => setSubModalOpen(true)}
              aria-pressed={Boolean(selectedSub)}
              className={cn(
                "inline-flex h-10 min-w-0 flex-auto items-center justify-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
                selectedSub
                  ? "border-[#FF6B00]/30 bg-[#FFF0E6] text-[#FF6B00]"
                  : "border-[#E3E5E8] bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
              )}
            >
              <span data-mobile-filter-label className="truncate">{subButtonLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            </button>
          )}

          {hasTopics && (
            <button
              type="button"
              onClick={() => setTopicModalOpen(true)}
              aria-pressed={Boolean(selectedTopicItem)}
              className={cn(
                "inline-flex h-10 min-w-0 flex-auto items-center justify-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
                selectedTopicItem
                  ? "border-[#FF6B00]/30 bg-[#FFF0E6] text-[#FF6B00]"
                  : "border-[#E3E5E8] bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
              )}
            >
              <span data-mobile-filter-label className="truncate">{topicButtonLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            </button>
          )}

          <div className="ml-auto shrink-0">{filtersControl}</div>
        </div>

        {hasSubcategories && (
          <SubcategoryModal
            open={subModalOpen}
            onOpenChange={setSubModalOpen}
            categorySlug={category.slug}
            subcategories={subcategories}
            selectedSubcategorySlug={subcategorySlug}
            onSelect={onSubcategoryChange}
          />
        )}

        {hasTopics && (
          <TopicModal
            open={topicModalOpen}
            onOpenChange={setTopicModalOpen}
            categorySlug={category.slug}
            topics={activeTopics}
            selectedTopic={topic}
            onSelect={onTopicChange}
          />
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      <div data-testid="catalog-filter-row" className="flex w-full items-center gap-3">
        <div data-testid="catalog-filter-left" className="flex min-w-0 flex-1 items-center">
          {hasSubcategories && (
            <div
              className={cn(
                "flex h-11 min-w-0 items-center overflow-hidden rounded-full border border-[#E3E5E8] bg-white px-1.5 transition-[max-width,margin] duration-200 ease-out",
                renderTopics && topicsExpanded ? "mr-3" : "mr-0",
                hasTopics ? "w-auto max-w-[min(520px,46%)] shrink-0" : "w-auto max-w-full",
              )}
            >
              {subOverflow ? (
                <button
                  type="button"
                  onClick={() => setSubModalOpen(true)}
                  aria-expanded={subModalOpen}
                  aria-haspopup="dialog"
                  className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-medium text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#1F2328] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]"
                >
                  <span>{t("catalogSubcategoryLabel")}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-current" aria-hidden />
                </button>
              ) : (
                <span className="inline-flex h-full shrink-0 cursor-default select-none items-center gap-1 whitespace-nowrap px-3 text-sm font-medium text-[#6B7280]">
                  <span>{t("catalogSubcategoryLabel")}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-[#9AA0A6]" aria-hidden />
                </span>
              )}
              <div className="h-5 w-px shrink-0 bg-[#E3E5E8]" aria-hidden />
              <div
                ref={subScrollRef}
                role="group"
                className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-2.5 no-scrollbar"
              >
                {orderedSubcategories.map((sub) => {
                  const active = subcategorySlug === sub.slug;
                  const emoji = subcategoryEmoji(sub, category.slug);
                  return (
                    <button
                      key={sub.slug}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSubcategoryChange(active ? "" : sub.slug)}
                      className={cn(
                        "inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
                        active
                          ? "bg-[#FFF0E6] text-[#FF6B00]"
                          : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                      )}
                    >
                      {emoji && <span aria-hidden>{emoji}</span>}
                      <span>{subcategoryLabel(sub, language)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {renderTopics && (
            <div
              aria-hidden={!topicsExpanded}
              className={cn(
                "min-w-0 overflow-hidden transition-[max-width,opacity] duration-200 ease-out",
                topicsExpanded ? "max-w-full opacity-100" : "pointer-events-none max-w-0 opacity-0",
              )}
            >
              <div className="flex h-11 min-w-0 flex-initial items-center overflow-hidden rounded-full border border-[#E3E5E8] bg-white px-1.5">
                {showTopicDropdown ? (
                  <button
                    type="button"
                    onClick={() => setTopicModalOpen(true)}
                    aria-expanded={topicModalOpen}
                    aria-haspopup="dialog"
                    className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-medium text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#1F2328] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]"
                  >
                    <span>{t("catalogTopicLabel")}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-current" aria-hidden />
                  </button>
                ) : (
                  <span className="inline-flex h-full shrink-0 cursor-default select-none items-center gap-1 whitespace-nowrap px-3 text-sm font-medium text-[#6B7280]">
                    <span>{t("catalogTopicLabel")}</span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#9AA0A6]" aria-hidden />
                  </span>
                )}
                <div className="h-5 w-px shrink-0 bg-[#E3E5E8]" aria-hidden />
                <div
                  ref={topicScrollRef}
                  role="group"
                  className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-2 no-scrollbar"
                >
                  {displayedTopics.map((item) => {
                    const localized = localizeTopicLabel(item.name, language);
                    const active =
                      normalizeTopicKey(topic) !== "" &&
                      normalizeTopicKey(item.name) === normalizeTopicKey(topic);
                    return (
                      <button
                        key={item.normalized_name}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onTopicChange(active ? "" : item.name)}
                        className={cn(
                          "inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
                          active
                            ? "bg-[#FFF0E6] text-[#FF6B00]"
                            : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                        )}
                      >
                        <span>{localized.full}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        <div data-testid="catalog-filter-right" className="shrink-0">
          {filtersControl}
        </div>
      </div>

      {hasSubcategories && (
        <SubcategoryModal
          open={subModalOpen}
          onOpenChange={setSubModalOpen}
          categorySlug={category.slug}
          subcategories={subcategories}
          selectedSubcategorySlug={subcategorySlug}
          onSelect={onSubcategoryChange}
        />
      )}

      {hasTopics && (
        <TopicModal
          open={topicModalOpen}
          onOpenChange={setTopicModalOpen}
          categorySlug={category.slug}
          topics={activeTopics}
          selectedTopic={topic}
          onSelect={onTopicChange}
        />
      )}
    </div>
  );
};

export default CatalogFilterRow;
