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
  subcategoryEmoji,
  subcategoryLabel,
  type CatalogCategory,
} from "@/lib/catalog";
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
  const pushedHistoryRef = useRef(false);
  const closingViaPopRef = useRef(false);
  const pendingSelectionRef = useRef<{ category: string; subcategory: string } | null>(null);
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
    if (!open || !isMobile) return;
    if (!pushedHistoryRef.current) {
      window.history.pushState({ ...(window.history.state ?? {}), catalogMoreModal: true, step: mobileStepRef.current }, "");
      pushedHistoryRef.current = true;
    }
    const handlePopState = () => {
      const pending = pendingSelectionRef.current;
      if (pending) {
        pendingSelectionRef.current = null;
        onSelectRef.current(pending.category, pending.subcategory, "");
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
          setActiveSubcategorySlug("");
          window.history.pushState({ ...(window.history.state ?? {}), catalogMoreModal: true, step: "categories" }, "");
          pushedHistoryRef.current = true;
        }
        return;
      }
      if (step === "subcategories") {
        setMobileStep("categories");
        setActiveSubcategorySlug("");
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

  const selectAndStayOpen = (catSlug: string, subSlug: string) => {
    setActiveCategorySlug(catSlug);
    setActiveSubcategorySlug(subSlug);
    setTopicQuery("");
    if (catSlug === selectedCategorySlug && subSlug === selectedSubcategorySlug) return;
    if (pushedHistoryRef.current) {
      pendingSelectionRef.current = { category: catSlug, subcategory: subSlug };
      pushedHistoryRef.current = false;
      window.history.back();
      return;
    }
    onSelect(catSlug, subSlug, "");
  };

  const pickCategory = (category: CatalogCategory) => {
    if (!hasNestedItems(category)) {
      commitSelection(category.slug, "", "");
      return;
    }
    setMobileStep(category.subcategories.length > 0 ? "subcategories" : "topics");
    selectAndStayOpen(category.slug, "");
  };

  const pickSubcategory = (categorySlug: string, subcategorySlug: string, hasTopics: boolean) => {
    if (!hasTopics) {
      commitSelection(categorySlug, subcategorySlug, "");
      return;
    }
    setMobileStep("topics");
    selectAndStayOpen(categorySlug, subcategorySlug);
  };

  const handleMobileBack = () => {
    if (mobileStep === "topics") {
      if (activeCategory && activeCategory.subcategories.length > 0) {
        setMobileStep("subcategories");
      } else {
        setMobileStep("categories");
        setActiveSubcategorySlug("");
      }
      return;
    }
    if (mobileStep === "subcategories") {
      setMobileStep("categories");
      setActiveSubcategorySlug("");
      return;
    }
    setOpen(false);
  };

  const mobileTitle =
    mobileStep === "categories"
      ? t("catalogCategoriesTitle")
      : mobileStep === "subcategories"
        ? t("catalogSubcategoriesTitle")
        : t("catalogTopicsTitle");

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
            <DialogPrimitive.Content className="fixed inset-0 z-50 h-[100dvh] w-screen bg-white outline-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0">
              <DialogTitle className="sr-only">{mobileTitle}</DialogTitle>
              <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
                <div className="flex h-14 shrink-0 items-center gap-2 border-b border-[#E3E5E8] px-3">
                  <button
                    type="button"
                    aria-label={t("back")}
                    onClick={handleMobileBack}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#1F2328] transition-colors hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden />
                  </button>
                  <h2 className="truncate text-lg font-semibold text-[#1F2328]">{mobileTitle}</h2>
                </div>

                {mobileStep === "categories" && (
                  <ul className="flex-1 overflow-y-auto py-2">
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
                  <ul className="flex-1 overflow-y-auto py-2">
                    {subcategories.map((sub) => {
                      const selected =
                        activeCategory.slug === selectedCategorySlug && sub.slug === selectedSubcategorySlug;
                      const emoji = subcategoryEmoji(sub, activeCategory.slug);
                      const hasTopics = getActiveTopicsForScope(activeCategory, sub.slug).length > 0;
                      return (
                        <li key={sub.slug} className="px-3 py-0.5">
                          <button
                            type="button"
                            onClick={() => pickSubcategory(activeCategory.slug, sub.slug, hasTopics)}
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
                    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5">
                      <TopicGroups
                        categorySlug={activeCategory.slug}
                        topics={activeTopics}
                        query={topicQuery}
                        selectedTopic={topicInMenu}
                        onSelect={(topicName) => commitSelection(activeCategory.slug, activeSubcategorySlug, topicName)}
                      />
                    </div>
                  </>
                )}
              </div>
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
              <div className="shrink-0 border-b border-[#E3E5E8] px-4 py-3 text-center text-sm font-semibold text-[#1F2328]">
                {t("catalogCategoriesTitle")}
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
                  "shrink-0 border-b border-[#E3E5E8] px-4 py-3 text-center text-sm font-semibold",
                  showSubsColumn ? "text-[#1F2328]" : "text-[#9AA0A6]",
                )}
              >
                {t("catalogSubcategoriesTitle")}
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
                          onClick={() => pickSubcategory(activeCategory.slug, sub.slug, hasTopics)}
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
                  "shrink-0 border-b border-[#E3E5E8] px-4 py-3 text-center text-sm font-semibold",
                  showTopicsColumn ? "text-[#1F2328]" : "text-[#9AA0A6]",
                )}
              >
                {t("catalogTopicsTitle")}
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
                      onSelect={(topicName) => commitSelection(activeCategory.slug, activeSubcategorySlug, topicName)}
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
