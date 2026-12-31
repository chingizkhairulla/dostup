import { useEffect, useMemo, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, ChevronRight } from "lucide-react";
import TopicGroups, { TopicSearchField } from "@/components/marketplace/TopicGroups";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  categoryLabel,
  getActiveTopicsForScope,
  resolveTopicForSubcategory,
  subcategoryEmoji,
  subcategoryLabel,
  type CatalogCategory,
} from "@/lib/catalog";
import { normalizeTopicKey } from "@/lib/taxonomyData";
import { cn } from "@/lib/utils";

type CategoryMenuProps = {
  categories: CatalogCategory[];
  selectedCategorySlug: string;
  selectedSubcategorySlug: string;
  selectedTopic: string;
  onSelect: (categorySlug: string, subcategorySlug: string, topic: string) => void;
};

type MobileStep = "categories" | "subcategories" | "topics";

const CategoryMenu = ({
  categories,
  selectedCategorySlug,
  selectedSubcategorySlug,
  selectedTopic,
  onSelect,
}: CategoryMenuProps) => {
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [activeCategorySlug, setActiveCategorySlug] = useState<string>("");
  const [activeSubcategorySlug, setActiveSubcategorySlug] = useState<string>("");
  const [mobileStep, setMobileStep] = useState<MobileStep>("categories");
  const [topicQuery, setTopicQuery] = useState("");
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [viewportStyle, setViewportStyle] = useState<{ bottom: number; height: number } | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const pushedHistoryRef = useRef(false);
  const closingViaPopRef = useRef(false);
  const pendingSelectionRef = useRef<{ category: string; subcategory: string; topic: string } | null>(null);
  const onSelectRef = useRef(onSelect);
  const prevOpenRef = useRef(false);
  const mobileStepRef = useRef<MobileStep>(mobileStep);
  const activeCategorySlugRef = useRef(activeCategorySlug);
  const categoriesRef = useRef(categories);
  mobileStepRef.current = mobileStep;
  activeCategorySlugRef.current = activeCategorySlug;
  categoriesRef.current = categories;
  onSelectRef.current = onSelect;

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open) {
      setActiveCategorySlug("");
      setActiveSubcategorySlug("");
      setMobileStep("categories");
      setTopicQuery("");
      setDragY(0);
      setDragging(false);
      setViewportStyle(null);
      touchStartYRef.current = null;
      if (pushedHistoryRef.current && !closingViaPopRef.current) {
        pushedHistoryRef.current = false;
        window.history.back();
      }
      closingViaPopRef.current = false;
      return;
    }
    if (!wasOpen) {
      setActiveCategorySlug(selectedCategorySlug);
      setActiveSubcategorySlug(selectedCategorySlug ? selectedSubcategorySlug : "");
      setMobileStep("categories");
    }
  }, [open, selectedCategorySlug, selectedSubcategorySlug]);

  useEffect(() => {
    if (!open || !isMobile) {
      setViewportStyle(null);
      return;
    }
    const update = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setViewportStyle(null);
        return;
      }
      const bottom = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const available = Math.max(0, Math.floor(vv.height));
      const height = Math.min(available, Math.max(Math.min(260, available), Math.round(available * 0.82)));
      setViewportStyle({ bottom, height });
    };
    update();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [open, isMobile]);

  useEffect(() => {
    if (!open || !isMobile) return;
    if (!pushedHistoryRef.current) {
      window.history.pushState({ ...(window.history.state ?? {}), catalogMoreModal: true, step: mobileStepRef.current }, "");
      pushedHistoryRef.current = true;
    }
    const handlePopState = () => {
      const pending = pendingSelectionRef.current;
      if (pending) {
        pendingSelectionRef.current = null;
        onSelectRef.current(pending.category, pending.subcategory, pending.topic);
        window.history.pushState({ ...(window.history.state ?? {}), catalogMoreModal: true, step: mobileStepRef.current }, "");
        pushedHistoryRef.current = true;
        return;
      }
      if (!pushedHistoryRef.current) return;
      pushedHistoryRef.current = false;
      const step = mobileStepRef.current;
      const cat = categoriesRef.current.find((item) => item.slug === activeCategorySlugRef.current);
      if (step === "topics") {
        if (cat && cat.subcategories.length > 0) {
          setMobileStep("subcategories");
          window.history.pushState({ ...(window.history.state ?? {}), catalogMoreModal: true, step: "subcategories" }, "");
          pushedHistoryRef.current = true;
        } else {
          setMobileStep("categories");
          window.history.pushState({ ...(window.history.state ?? {}), catalogMoreModal: true, step: "categories" }, "");
          pushedHistoryRef.current = true;
        }
        return;
      }
      if (step === "subcategories") {
        setMobileStep("categories");
        window.history.pushState({ ...(window.history.state ?? {}), catalogMoreModal: true, step: "categories" }, "");
        pushedHistoryRef.current = true;
        return;
      }
      closingViaPopRef.current = true;
      setOpen(false);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [open, isMobile]);

  const activeCategory = categories.find((cat) => cat.slug === activeCategorySlug);
  const subcategories = activeCategory?.subcategories ?? [];
  const waitsForSubcategory = subcategories.length > 0 && !activeSubcategorySlug;

  const activeTopics = useMemo(
    () => (waitsForSubcategory ? [] : getActiveTopicsForScope(activeCategory, activeSubcategorySlug)),
    [activeCategory, activeSubcategorySlug, waitsForSubcategory],
  );

  if (categories.length === 0) return null;

  const topicInMenu =
    activeCategorySlug === selectedCategorySlug && activeSubcategorySlug === selectedSubcategorySlug
      ? selectedTopic
      : "";

  const canResetCategory = Boolean(selectedCategorySlug);
  const canResetSubcategory = Boolean(
    activeCategory && activeCategory.slug === selectedCategorySlug && selectedSubcategorySlug,
  );

  const hasNestedItems = (category: CatalogCategory) =>
    category.subcategories.length > 0 || getActiveTopicsForScope(category, "").length > 0;

  const commitSelection = (catSlug: string, subSlug: string, topicName: string) => {
    if (pushedHistoryRef.current) {
      closingViaPopRef.current = true;
      pushedHistoryRef.current = false;
    }
    setMobileStep("categories");
    onSelect(catSlug, subSlug, topicName);
    setOpen(false);
  };

  const selectAndStayOpen = (catSlug: string, subSlug: string, nextTopic = "") => {
    setActiveCategorySlug(catSlug);
    setActiveSubcategorySlug(subSlug);
    setTopicQuery("");
    if (
      catSlug === selectedCategorySlug &&
      subSlug === selectedSubcategorySlug &&
      nextTopic === selectedTopic
    ) {
      return;
    }
    if (pushedHistoryRef.current) {
      pendingSelectionRef.current = { category: catSlug, subcategory: subSlug, topic: nextTopic };
      pushedHistoryRef.current = false;
      window.history.back();
      return;
    }
    onSelect(catSlug, subSlug, nextTopic);
  };

  const handleResetCategory = () => {
    selectAndStayOpen("", "", "");
  };

  const handleResetSubcategory = () => {
    if (!activeCategory) return;
    selectAndStayOpen(activeCategory.slug, "", "");
  };

  const pickCategory = (category: CatalogCategory) => {
    if (category.slug === selectedCategorySlug) {
      setActiveCategorySlug(category.slug);
      setActiveSubcategorySlug(selectedSubcategorySlug);
      if (isMobile && hasNestedItems(category)) {
        setMobileStep(category.subcategories.length > 0 ? "subcategories" : "topics");
      }
      return;
    }
    if (!hasNestedItems(category)) {
      commitSelection(category.slug, "", "");
      return;
    }
    if (isMobile) {
      setMobileStep(category.subcategories.length > 0 ? "subcategories" : "topics");
    }
    selectAndStayOpen(category.slug, "", "");
  };

  const pickSubcategory = (category: CatalogCategory, subcategorySlug: string, hasTopics: boolean) => {
    if (category.slug === selectedCategorySlug && subcategorySlug === selectedSubcategorySlug) {
      setActiveSubcategorySlug(subcategorySlug);
      if (isMobile && hasTopics) {
        setMobileStep("topics");
      }
      return;
    }
    const nextTopic =
      category.slug === selectedCategorySlug
        ? resolveTopicForSubcategory(category, subcategorySlug, selectedTopic)
        : "";
    if (!hasTopics) {
      commitSelection(category.slug, subcategorySlug, "");
      return;
    }
    if (isMobile) {
      setMobileStep("topics");
    }
    selectAndStayOpen(category.slug, subcategorySlug, nextTopic);
  };

  const pickTopic = (catSlug: string, subSlug: string, topicName: string) => {
    if (!topicName) {
      selectAndStayOpen(catSlug, subSlug, "");
      return;
    }
    const isSelected =
      Boolean(topicInMenu) &&
      (topicName === topicInMenu || normalizeTopicKey(topicName) === normalizeTopicKey(topicInMenu));
    if (isSelected) {
      selectAndStayOpen(catSlug, subSlug, "");
      return;
    }
    commitSelection(catSlug, subSlug, topicName);
  };

  const handleMobileBack = () => {
    if (mobileStep === "topics") {
      if (activeCategory && activeCategory.subcategories.length > 0) {
        setMobileStep("subcategories");
      } else {
        setMobileStep("categories");
      }
      return;
    }
    if (mobileStep === "subcategories") {
      setMobileStep("categories");
      return;
    }
    setOpen(false);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const y = e.touches[0]?.clientY;
    if (typeof y !== "number") return;
    touchStartYRef.current = y;
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const startY = touchStartYRef.current;
    const currentY = e.touches[0]?.clientY;
    if (startY === null || typeof currentY !== "number") return;
    setDragY(Math.max(0, currentY - startY));
  };

  const handleTouchEnd = () => {
    setDragging(false);
    touchStartYRef.current = null;
    if (dragY > 70) {
      setDragY(0);
      setOpen(false);
      return;
    }
    setDragY(0);
  };

  const resetButtonClass =
    "shrink-0 rounded border-0 bg-transparent p-0 text-sm font-medium text-[#FF6B00] transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00]";

  const mobileTitle =
    mobileStep === "categories"
      ? t("catalogCategoriesTitle")
      : mobileStep === "subcategories"
        ? t("catalogSubcategoriesTitle")
        : t("catalogTopicsTitle");

  const showMobileReset =
    (mobileStep === "categories" && canResetCategory) ||
    (mobileStep === "subcategories" && canResetSubcategory);

  const handleMobileReset = () => {
    if (mobileStep === "categories") {
      handleResetCategory();
    } else if (mobileStep === "subcategories") {
      handleResetSubcategory();
    }
  };

  const triggerButton = (
    <button
      type="button"
      aria-expanded={open}
      aria-haspopup="dialog"
      onClick={() => setOpen(true)}
      className="inline-flex h-11 items-center whitespace-nowrap rounded-full border border-[#E3E5E8] bg-white px-5 sm:px-6 text-[15px] font-medium text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#1F2328] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0"
    >
      {t("catalogMore")}
    </button>
  );

  if (isMobile) {
    return (
      <>
        {triggerButton}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
            <DialogPrimitive.Content
              onOpenAutoFocus={(e) => e.preventDefault()}
              style={{
                bottom: viewportStyle ? `${viewportStyle.bottom}px` : undefined,
                height: viewportStyle ? `${viewportStyle.height}px` : undefined,
                transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
              }}
              className={cn(
                "fixed inset-x-0 bottom-0 z-50 flex h-[82dvh] flex-col rounded-t-2xl border-t border-[#E3E5E8] bg-white pb-[env(safe-area-inset-bottom)] shadow-xl outline-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom",
                !dragging && dragY > 0 && "transition-transform",
              )}
            >
              <DialogTitle className="sr-only">{mobileTitle}</DialogTitle>
              <div
                className="shrink-0 touch-none border-b border-[#E3E5E8] px-4 pt-2.5 pb-3"
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={handleTouchEnd}
              >
                <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#D1D5DB]" />
                <div className="flex min-h-8 items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {mobileStep !== "categories" && (
                      <button
                        type="button"
                        aria-label={t("back")}
                        onClick={handleMobileBack}
                        className="-ml-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#1F2328] transition-colors hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0"
                      >
                        <ArrowLeft className="h-5 w-5" aria-hidden />
                      </button>
                    )}
                    <h2 className="truncate text-left text-lg font-semibold text-[#1F2328]">{mobileTitle}</h2>
                  </div>
                  {showMobileReset && (
                    <button
                      type="button"
                      onClick={handleMobileReset}
                      className={resetButtonClass}
                    >
                      {t("catalogReset")}
                    </button>
                  )}
                </div>
              </div>

              {mobileStep === "categories" && (
                <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2">
                  {categories.map((category) => {
                    const selected = category.slug === selectedCategorySlug;
                    return (
                      <li key={category.slug} className="px-3 py-0.5">
                        <button
                          type="button"
                          onClick={() => pickCategory(category)}
                          className={cn(
                            "flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left text-[16px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
                            selected
                              ? "bg-[#FFF0E6] text-[#FF6B00]"
                              : "bg-white text-[#6B7280] [@media(hover:hover)]:hover:bg-[#F3F4F6] [@media(hover:hover)]:hover:text-[#1F2328]",
                          )}
                        >
                          <span className="truncate">
                            {category.emoji ? `${category.emoji} ` : ""}
                            {categoryLabel(category, language)}
                          </span>
                          {hasNestedItems(category) && (
                            <ChevronRight className="h-4 w-4 shrink-0 opacity-70" aria-hidden />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {mobileStep === "subcategories" && activeCategory && (
                <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2">
                  {subcategories.map((sub) => {
                    const selected =
                      activeCategory.slug === selectedCategorySlug && sub.slug === selectedSubcategorySlug;
                    const emoji = subcategoryEmoji(sub, activeCategory.slug);
                    const hasTopics = getActiveTopicsForScope(activeCategory, sub.slug).length > 0;
                    return (
                      <li key={sub.slug} className="px-3 py-0.5">
                        <button
                          type="button"
                          onClick={() => pickSubcategory(activeCategory, sub.slug, hasTopics)}
                          className={cn(
                            "flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left text-[16px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
                            selected
                              ? "bg-[#FFF0E6] text-[#FF6B00]"
                              : "bg-white text-[#6B7280] [@media(hover:hover)]:hover:bg-[#F3F4F6] [@media(hover:hover)]:hover:text-[#1F2328]",
                          )}
                        >
                          <span className="truncate">
                            {emoji ? `${emoji} ` : ""}
                            {subcategoryLabel(sub, language)}
                          </span>
                          {hasTopics && (
                            <ChevronRight className="h-4 w-4 shrink-0 opacity-70" aria-hidden />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {mobileStep === "topics" && activeCategory && (
                <>
                  <div className="shrink-0 px-4 py-3">
                    <TopicSearchField value={topicQuery} onChange={setTopicQuery} />
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5">
                    <TopicGroups
                      categorySlug={activeCategory.slug}
                      topics={activeTopics}
                      query={topicQuery}
                      selectedTopic={topicInMenu}
                      onSelect={(topicName) => pickTopic(activeCategory.slug, activeSubcategorySlug, topicName)}
                    />
                  </div>
                </>
              )}
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </Dialog>
      </>
    );
  }

  const showSubsColumn = subcategories.length > 0;
  const showTopicsColumn = activeTopics.length > 0;

  return (
    <>
      {triggerButton}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          hideCloseButton
          overlayClassName="bg-black/50"
          className="w-[min(780px,calc(100vw-48px))] max-w-none gap-0 overflow-hidden rounded-2xl border border-[#E3E5E8] bg-white p-0 shadow-xl"
        >
          <DialogTitle className="sr-only">{t("catalogCategoriesTitle")}</DialogTitle>
          <div className="grid h-[480px] max-h-[72vh] grid-cols-3">
            <div className="flex min-h-0 min-w-0 flex-col border-r border-[#E3E5E8]">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E3E5E8] px-4 py-3 text-left text-sm font-semibold text-[#1F2328]">
                <span className="truncate">{t("catalogCategoriesTitle")}</span>
                {canResetCategory && (
                  <button
                    type="button"
                    onClick={handleResetCategory}
                    className={resetButtonClass}
                  >
                    {t("catalogReset")}
                  </button>
                )}
              </div>
              <ul className="flex-1 overflow-y-auto p-2" role="listbox" aria-label={t("catalogCategoriesTitle")}>
                {categories.map((category) => {
                  const isSelected = category.slug === selectedCategorySlug;
                  return (
                    <li key={category.slug}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => pickCategory(category)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
                          isSelected
                            ? "bg-[#FFF0E6] text-[#FF6B00]"
                            : "bg-white text-[#6B7280] [@media(hover:hover)]:hover:bg-[#F3F4F6] [@media(hover:hover)]:hover:text-[#1F2328]",
                        )}
                      >
                        {category.emoji && <span aria-hidden>{category.emoji}</span>}
                        <span className="min-w-0 flex-1 truncate">{categoryLabel(category, language)}</span>
                        {hasNestedItems(category) && <ChevronRight className="h-4 w-4 shrink-0 opacity-70" aria-hidden />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex min-h-0 min-w-0 flex-col border-r border-[#E3E5E8]">
              <div
                className={cn(
                  "flex shrink-0 items-center justify-between gap-2 border-b border-[#E3E5E8] px-4 py-3 text-left text-sm font-semibold",
                  showSubsColumn ? "text-[#1F2328]" : "text-[#9AA0A6]",
                )}
              >
                <span className="truncate">{t("catalogSubcategoriesTitle")}</span>
                {canResetSubcategory && (
                  <button
                    type="button"
                    onClick={handleResetSubcategory}
                    className={resetButtonClass}
                  >
                    {t("catalogReset")}
                  </button>
                )}
              </div>
              {showSubsColumn && activeCategory && (
                <ul className="flex-1 overflow-y-auto p-2" role="listbox" aria-label={t("catalogSubcategoriesTitle")}>
                  {subcategories.map((sub) => {
                    const isSelected =
                      activeCategory.slug === selectedCategorySlug && sub.slug === selectedSubcategorySlug;
                    const hasTopics = getActiveTopicsForScope(activeCategory, sub.slug).length > 0;
                    const emoji = subcategoryEmoji(sub, activeCategory.slug);
                    return (
                      <li key={sub.slug}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => pickSubcategory(activeCategory, sub.slug, hasTopics)}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
                            isSelected
                              ? "bg-[#FFF0E6] text-[#FF6B00]"
                              : "bg-white text-[#6B7280] [@media(hover:hover)]:hover:bg-[#F3F4F6] [@media(hover:hover)]:hover:text-[#1F2328]",
                          )}
                        >
                          {emoji && <span aria-hidden>{emoji}</span>}
                          <span className="min-w-0 flex-1 truncate">{subcategoryLabel(sub, language)}</span>
                          {hasTopics && <ChevronRight className="h-4 w-4 shrink-0 opacity-70" aria-hidden />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex min-h-0 min-w-0 flex-col">
              <div
                className={cn(
                  "flex shrink-0 items-center justify-between gap-2 border-b border-[#E3E5E8] px-4 py-3 text-left text-sm font-semibold",
                  showTopicsColumn ? "text-[#1F2328]" : "text-[#9AA0A6]",
                )}
              >
                <span className="truncate">{t("catalogTopicsTitle")}</span>
              </div>
              {showTopicsColumn && activeCategory && (
                <>
                  <div className="shrink-0 px-4 pb-2 pt-3">
                    <TopicSearchField value={topicQuery} onChange={setTopicQuery} />
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1">
                    <TopicGroups
                      categorySlug={activeCategory.slug}
                      topics={activeTopics}
                      query={topicQuery}
                      selectedTopic={topicInMenu}
                      onSelect={(topicName) => pickTopic(activeCategory.slug, activeSubcategorySlug, topicName)}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CategoryMenu;
