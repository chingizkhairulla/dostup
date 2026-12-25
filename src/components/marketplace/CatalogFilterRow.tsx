import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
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

function useIsOverflowing(ref: React.RefObject<HTMLElement | null>, depKey: string) {
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) {
      setOverflowing(false);
      return;
    }
    const measure = () => {
      setOverflowing(el.scrollWidth > el.clientWidth + 1);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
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
  const subButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const topicScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileRowRef = useRef<HTMLDivElement | null>(null);
  const wasSubVisibleRef = useRef(false);
  const [subIndicator, setSubIndicator] = useState<{ left: number; width: number; visible: boolean; animate: boolean }>({
    left: 0,
    width: 0,
    visible: false,
    animate: false,
  });

  const category = categories.find((item) => item.slug === categorySlug);

  const subcategories = useMemo(
    () => category?.subcategories ?? [],
    [category?.subcategories],
  );

  const activeTopics = useMemo(
    () => getActiveTopicsForScope(category, subcategorySlug),
    [category, subcategorySlug],
  );

  const orderedTopics = useMemo(
    () => reorderWithSelectedFirst(activeTopics, topic, (item) => item.name),
    [activeTopics, topic],
  );

  const hasSubcategories = subcategories.length > 0;
  const hasTopics = orderedTopics.length > 0;
  const [renderTopics, setRenderTopics] = useState(hasTopics);
  const [topicsExpanded, setTopicsExpanded] = useState(hasTopics);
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
  const subOverflow = useIsOverflowing(subScrollRef, `${subcategories.length}:${subcategorySlug}:${language}:${isMobile}:${hasTopics}`);
  const topicOverflow = useIsOverflowing(topicScrollRef, `${orderedTopics.length}:${topic}:${subcategorySlug}:${language}:${isMobile}:${topicsExpanded}`);
  const showTopicDropdown = topicsExpanded && topicOverflow;
  const selectedSub = hasSubcategories
    ? subcategories.find((sub) => sub.slug === subcategorySlug)
    : undefined;

  useLayoutEffect(() => {
    if (isMobile || !hasSubcategories) {
      wasSubVisibleRef.current = false;
      return;
    }
    const update = () => {
      const btn = subcategorySlug ? subButtonRefs.current[subcategorySlug] : null;
      if (!btn) {
        wasSubVisibleRef.current = false;
        setSubIndicator((prev) => ({ ...prev, visible: false }));
        return;
      }
      const nextLeft = btn.offsetLeft;
      const nextWidth = btn.offsetWidth;
      const shouldAnimate = wasSubVisibleRef.current;
      wasSubVisibleRef.current = true;
      setSubIndicator({ left: nextLeft, width: nextWidth, visible: true, animate: shouldAnimate });
    };
    update();
    const container = subScrollRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(container);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [isMobile, hasSubcategories, subcategorySlug, subcategories, language]);
  const selectedTopicItem = hasTopics
    ? orderedTopics.find((item) => normalizeTopicKey(item.name) === normalizeTopicKey(topic) && normalizeTopicKey(topic) !== "")
    : undefined;

  useEffect(() => {
    if (!isMobile) {
      setHideFilterLabel(false);
      return;
    }
    if (selectedSub || selectedTopicItem) {
      setHideFilterLabel(true);
      return;
    }
    const row = mobileRowRef.current;
    if (!row) {
      setHideFilterLabel(false);
      return;
    }
    const check = () => {
      setHideFilterLabel(row.scrollWidth > row.clientWidth + 1);
    };
    setHideFilterLabel(false);
    const id = window.requestAnimationFrame(check);
    return () => window.cancelAnimationFrame(id);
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
                "inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors focus-ring",
                selectedSub
                  ? "border-[#FF6B00]/30 bg-[#FFF0E6] text-[#FF6B00]"
                  : "border-[#E3E5E8] bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
              )}
            >
              <span className="truncate">{subButtonLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            </button>
          )}

          {hasTopics && (
            <button
              type="button"
              onClick={() => setTopicModalOpen(true)}
              aria-pressed={Boolean(selectedTopicItem)}
              className={cn(
                "inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors focus-ring",
                selectedTopicItem
                  ? "border-[#FF6B00]/30 bg-[#FFF0E6] text-[#FF6B00]"
                  : "border-[#E3E5E8] bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
              )}
            >
              <span className="truncate">{topicButtonLabel}</span>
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
                  className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-medium text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#1F2328] focus-ring"
                >
                  <span>{t("catalogSubcategoryLabel")}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-current" aria-hidden />
                </button>
              ) : (
                <span className="inline-flex h-full shrink-0 cursor-default select-none items-center whitespace-nowrap px-3 text-sm font-medium text-[#6B7280]">
                  {t("catalogSubcategoryLabel")}
                </span>
              )}
              <div className="h-5 w-px shrink-0 bg-[#E3E5E8]" aria-hidden />
              <div
                ref={subScrollRef}
                role="group"
                className="relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-2.5 no-scrollbar"
              >
                <span
                  aria-hidden
                  data-testid="subcategory-selector"
                  style={{
                    transform: `translateX(${subIndicator.left}px)`,
                    width: `${subIndicator.width}px`,
                    transitionTimingFunction: subIndicator.animate ? "cubic-bezier(0.22, 1, 0.36, 1)" : "ease-out",
                  }}
                  className={cn(
                    "pointer-events-none absolute inset-y-0 left-0 z-0 rounded-full bg-[#FFF0E6] will-change-[transform,width]",
                    subIndicator.animate
                      ? "transition-[transform,width,opacity] duration-300"
                      : "transition-opacity duration-200",
                    subIndicator.visible ? "opacity-100" : "opacity-0",
                  )}
                />
                {subcategories.map((sub) => {
                  const active = subcategorySlug === sub.slug;
                  const emoji = subcategoryEmoji(sub, category.slug);
                  return (
                    <button
                      key={sub.slug}
                      ref={(el) => {
                        subButtonRefs.current[sub.slug] = el;
                      }}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSubcategoryChange(active ? "" : sub.slug)}
                      className={cn(
                        "relative z-10 inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-transparent px-3 text-sm font-medium transition-colors focus-ring",
                        active
                          ? "text-[#FF6B00]"
                          : "text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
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
                    className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-medium text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#1F2328] focus-ring"
                  >
                    <span>{t("catalogTopicLabel")}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-current" aria-hidden />
                  </button>
                ) : (
                  <span className="inline-flex h-full shrink-0 cursor-default select-none items-center whitespace-nowrap px-3 text-sm font-medium text-[#6B7280]">
                    {t("catalogTopicLabel")}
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
                          "inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-medium transition-colors focus-ring",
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
