import { useEffect, useMemo, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  categoryLabel,
  getActiveTopicsForScope,
  reorderWithSelectedFirst,
  subcategoryEmoji,
  subcategoryLabel,
  type CatalogCategory,
} from "@/lib/catalog";
import { localizeTopicLabel, normalizeTopicKey } from "@/lib/taxonomyData";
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
  const pushedHistoryRef = useRef(false);
  const closingViaPopRef = useRef(false);
  const prevOpenRef = useRef(false);
  const mobileStepRef = useRef<MobileStep>(mobileStep);
  const activeCategorySlugRef = useRef(activeCategorySlug);
  const categoriesRef = useRef(categories);
  mobileStepRef.current = mobileStep;
  activeCategorySlugRef.current = activeCategorySlug;
  categoriesRef.current = categories;

  const orderedCategories = useMemo(
    () => reorderWithSelectedFirst(categories, selectedCategorySlug, (cat) => cat.slug),
    [categories, selectedCategorySlug],
  );

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open) {
      setActiveCategorySlug("");
      setActiveSubcategorySlug("");
      setMobileStep("categories");
      if (pushedHistoryRef.current && !closingViaPopRef.current) {
        pushedHistoryRef.current = false;
        window.history.back();
      }
      closingViaPopRef.current = false;
      return;
    }
    if (!wasOpen) {
      const initialCat = selectedCategorySlug || orderedCategories[0]?.slug || "";
      setActiveCategorySlug(initialCat);
      setActiveSubcategorySlug(selectedCategorySlug === initialCat ? selectedSubcategorySlug : "");
      setMobileStep("categories");
    }
  }, [open, orderedCategories, selectedCategorySlug, selectedSubcategorySlug]);

  useEffect(() => {
    if (!open || !isMobile) return;
    if (!pushedHistoryRef.current) {
      window.history.pushState({ ...(window.history.state ?? {}), catalogMoreModal: true, step: mobileStepRef.current }, "");
      pushedHistoryRef.current = true;
    }
    const handlePopState = () => {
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

  const activeCategory =
    orderedCategories.find((cat) => cat.slug === activeCategorySlug) ?? orderedCategories[0];

  const orderedSubcategories = useMemo(() => {
    const subs = activeCategory?.subcategories ?? [];
    if (activeCategory?.slug === selectedCategorySlug) {
      return reorderWithSelectedFirst(subs, selectedSubcategorySlug, (sub) => sub.slug);
    }
    return subs;
  }, [activeCategory, selectedCategorySlug, selectedSubcategorySlug]);

  const activeTopics = useMemo(() => {
    const list = getActiveTopicsForScope(activeCategory, activeSubcategorySlug);
    if (activeCategory?.slug === selectedCategorySlug) {
      return reorderWithSelectedFirst(list, selectedTopic, (item) => item.name);
    }
    return list;
  }, [activeCategory, activeSubcategorySlug, selectedCategorySlug, selectedTopic]);

  if (categories.length === 0) return null;

  const isTopicSelected = (topicName: string) =>
    activeCategory?.slug === selectedCategorySlug &&
    normalizeTopicKey(selectedTopic) !== "" &&
    normalizeTopicKey(topicName) === normalizeTopicKey(selectedTopic);

  const commitSelection = (catSlug: string, subSlug: string, topicName: string) => {
    if (pushedHistoryRef.current) {
      closingViaPopRef.current = true;
      pushedHistoryRef.current = false;
    }
    setMobileStep("categories");
    onSelect(catSlug, subSlug, topicName);
    setOpen(false);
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
                    {orderedCategories.map((category) => {
                      const selected = category.slug === selectedCategorySlug;
                      const hasSubs = category.subcategories.length > 0;
                      const hasTopics = getActiveTopicsForScope(category, "").length > 0;
                      return (
                        <li key={category.slug} className="px-3 py-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveCategorySlug(category.slug);
                              setActiveSubcategorySlug(
                                category.slug === selectedCategorySlug ? selectedSubcategorySlug : "",
                              );
                              if (hasSubs) {
                                setMobileStep("subcategories");
                              } else if (hasTopics) {
                                setMobileStep("topics");
                              } else {
                                commitSelection(category.slug, "", "");
                              }
                            }}
                            className={cn(
                              "flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left text-[16px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
                              selected
                                ? "bg-[#FFF0E6] text-[#FF6B00]"
                                : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                            )}
                          >
                            <span className="truncate">
                              {category.emoji ? `${category.emoji} ` : ""}
                              {categoryLabel(category, language)}
                            </span>
                            {(hasSubs || hasTopics) && (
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
                    <li className="px-3 py-0.5">
                      <button
                        type="button"
                        onClick={() => commitSelection(activeCategory.slug, "", "")}
                        className={cn(
                          "flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left text-[16px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
                          activeCategory.slug === selectedCategorySlug && !selectedSubcategorySlug
                            ? "bg-[#FFF0E6] text-[#FF6B00]"
                            : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                        )}
                      >
                        <span className="truncate">
                          {activeCategory.emoji ? `${activeCategory.emoji} ` : ""}
                          {categoryLabel(activeCategory, language)}
                        </span>
                      </button>
                    </li>
                    {orderedSubcategories.map((sub) => {
                      const selected =
                        activeCategory.slug === selectedCategorySlug && sub.slug === selectedSubcategorySlug;
                      const emoji = subcategoryEmoji(sub, activeCategory.slug);
                      const subTopics = getActiveTopicsForScope(activeCategory, sub.slug);
                      return (
                        <li key={sub.slug} className="px-3 py-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSubcategorySlug(sub.slug);
                              if (subTopics.length > 0) {
                                setMobileStep("topics");
                              } else {
                                commitSelection(activeCategory.slug, sub.slug, "");
                              }
                            }}
                            className={cn(
                              "flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left text-[16px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
                              selected
                                ? "bg-[#FFF0E6] text-[#FF6B00]"
                                : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                            )}
                          >
                            <span className="truncate">
                              {emoji ? `${emoji} ` : ""}
                              {subcategoryLabel(sub, language)}
                            </span>
                            {subTopics.length > 0 && (
                              <ChevronRight className="h-4 w-4 shrink-0 opacity-70" aria-hidden />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {mobileStep === "topics" && activeCategory && (
                  <ul className="flex-1 overflow-y-auto py-2">
                    <li className="px-3 py-0.5">
                      <button
                        type="button"
                        onClick={() => commitSelection(activeCategory.slug, activeSubcategorySlug, "")}
                        className={cn(
                          "flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left text-[16px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
                          activeCategory.slug === selectedCategorySlug &&
                            activeSubcategorySlug === selectedSubcategorySlug &&
                            !selectedTopic
                            ? "bg-[#FFF0E6] text-[#FF6B00]"
                            : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                        )}
                      >
                        <span className="truncate">
                          {activeSubcategorySlug
                            ? (() => {
                                const sub = activeCategory.subcategories.find((s) => s.slug === activeSubcategorySlug);
                                if (!sub) return categoryLabel(activeCategory, language);
                                const emoji = subcategoryEmoji(sub, activeCategory.slug);
                                return `${emoji ? `${emoji} ` : ""}${subcategoryLabel(sub, language)}`;
                              })()
                            : `${activeCategory.emoji ? `${activeCategory.emoji} ` : ""}${categoryLabel(activeCategory, language)}`}
                        </span>
                      </button>
                    </li>
                    {activeTopics.map((topic) => {
                      const localized = localizeTopicLabel(topic.name, language);
                      const selected = isTopicSelected(topic.name);
                      return (
                        <li key={topic.normalized_name} className="px-3 py-0.5">
                          <button
                            type="button"
                            onClick={() => commitSelection(activeCategory.slug, activeSubcategorySlug, topic.name)}
                            className={cn(
                              "flex w-full items-center rounded-xl px-4 py-3.5 text-left text-[16px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
                              selected
                                ? "bg-[#FFF0E6] text-[#FF6B00]"
                                : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                            )}
                          >
                            <span className="truncate">{localized.full}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </Dialog>
      </>
    );
  }

  const showSubsColumn = (activeCategory?.subcategories.length ?? 0) > 0;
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
                {orderedCategories.map((category) => {
                  const isActive = activeCategory?.slug === category.slug;
                  const isSelected = category.slug === selectedCategorySlug;
                  const hasNested =
                    category.subcategories.length > 0 || getActiveTopicsForScope(category, "").length > 0;
                  return (
                    <li key={category.slug}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected || isActive}
                        onMouseEnter={() => {
                          setActiveCategorySlug(category.slug);
                          setActiveSubcategorySlug(
                            category.slug === selectedCategorySlug ? selectedSubcategorySlug : "",
                          );
                        }}
                        onFocus={() => {
                          setActiveCategorySlug(category.slug);
                          setActiveSubcategorySlug(
                            category.slug === selectedCategorySlug ? selectedSubcategorySlug : "",
                          );
                        }}
                        onClick={() => commitSelection(category.slug, "", "")}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
                          isSelected
                            ? "bg-[#FFF0E6] text-[#FF6B00]"
                            : isActive
                              ? "bg-[#F3F4F6] text-[#1F2328]"
                              : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                        )}
                      >
                        {category.emoji && <span aria-hidden>{category.emoji}</span>}
                        <span className="min-w-0 flex-1 truncate">{categoryLabel(category, language)}</span>
                        {hasNested && <ChevronRight className="h-4 w-4 shrink-0 opacity-70" aria-hidden />}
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
                  {orderedSubcategories.map((sub) => {
                    const isSelected =
                      activeCategory.slug === selectedCategorySlug && sub.slug === selectedSubcategorySlug;
                    const isFocused = activeSubcategorySlug === sub.slug;
                    const emoji = subcategoryEmoji(sub, activeCategory.slug);
                    return (
                      <li key={sub.slug}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onMouseEnter={() => setActiveSubcategorySlug(sub.slug)}
                          onFocus={() => setActiveSubcategorySlug(sub.slug)}
                          onClick={() => commitSelection(activeCategory.slug, sub.slug, "")}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
                            isSelected
                              ? "bg-[#FFF0E6] text-[#FF6B00]"
                              : isFocused
                                ? "bg-[#F3F4F6] text-[#1F2328]"
                                : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                          )}
                        >
                          {emoji && <span aria-hidden>{emoji}</span>}
                          <span className="truncate">{subcategoryLabel(sub, language)}</span>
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
                <ul className="flex-1 overflow-y-auto p-2" role="listbox" aria-label={t("catalogTopicsTitle")}>
                  {activeTopics.map((topic) => {
                    const localized = localizeTopicLabel(topic.name, language);
                    const selected = isTopicSelected(topic.name);
                    return (
                      <li key={topic.normalized_name}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => commitSelection(activeCategory.slug, activeSubcategorySlug, topic.name)}
                          className={cn(
                            "flex w-full items-center rounded-xl px-3 py-2.5 text-left text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
                            selected
                              ? "bg-[#FFF0E6] text-[#FF6B00]"
                              : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                          )}
                        >
                          <span className="truncate">{localized.full}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CategoryMenu;
