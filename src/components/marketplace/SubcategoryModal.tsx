import { useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useLanguage } from "@/contexts/LanguageContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { subcategoryEmoji, subcategoryLabel, type CatalogSubcategory } from "@/lib/catalog";
import { cn } from "@/lib/utils";

type SubcategoryModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categorySlug: string;
  subcategories: CatalogSubcategory[];
  selectedSubcategorySlug: string;
  onSelect: (slug: string) => void;
};

const SubcategoryModal = ({
  open,
  onOpenChange,
  categorySlug,
  subcategories,
  selectedSubcategorySlug,
  onSelect,
}: SubcategoryModalProps) => {
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const pushedHistoryRef = useRef(false);
  const closingViaPopRef = useRef(false);
  const closingViaSelectRef = useRef(false);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => {
    if (!isMobile || !open) {
      if (pushedHistoryRef.current && !closingViaPopRef.current && !closingViaSelectRef.current) {
        pushedHistoryRef.current = false;
        window.history.back();
      } else {
        pushedHistoryRef.current = false;
      }
      closingViaPopRef.current = false;
      closingViaSelectRef.current = false;
      return;
    }
    if (!pushedHistoryRef.current) {
      window.history.pushState({ ...(window.history.state ?? {}), catalogSubcategoryModal: true }, "");
      pushedHistoryRef.current = true;
    }
    const handlePop = () => {
      if (!pushedHistoryRef.current) return;
      pushedHistoryRef.current = false;
      closingViaPopRef.current = true;
      onOpenChangeRef.current(false);
    };
    window.addEventListener("popstate", handlePop);
    return () => window.removeEventListener("popstate", handlePop);
  }, [open, isMobile]);

  const body = (
    <div className="flex max-h-[65vh] flex-col">
      <div className="px-5 pt-4 pb-3">
        <h2 className="text-center text-lg font-semibold text-[#1F2328]">{t("catalogSubcategoryLabel")}</h2>
      </div>
      <ul className="flex-1 overflow-y-auto px-3 pb-4">
        {subcategories.map((sub) => {
          const isSelected = sub.slug === selectedSubcategorySlug;
          const emoji = subcategoryEmoji(sub, categorySlug);
          return (
            <li key={sub.slug} className="py-0.5">
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  if (pushedHistoryRef.current) {
                    closingViaSelectRef.current = true;
                  }
                  onSelect(isSelected ? "" : sub.slug);
                  onOpenChange(false);
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-xl px-4 py-3 text-left text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
                  isSelected
                    ? "bg-[#FFF0E6] text-[#FF6B00]"
                    : "bg-white text-[#6B7280] [@media(hover:hover)]:hover:bg-[#F3F4F6] [@media(hover:hover)]:hover:text-[#1F2328]",
                )}
              >
                {emoji && <span aria-hidden>{emoji}</span>}
                <span className="truncate">{subcategoryLabel(sub, language)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent
          className="rounded-t-2xl border-[#E3E5E8] bg-white pb-[env(safe-area-inset-bottom)] [&>div:first-child]:mt-2.5 [&>div:first-child]:h-1 [&>div:first-child]:w-10 [&>div:first-child]:bg-[#D1D5DB]"
          overlayClassName="bg-black/50"
        >
          <DrawerTitle className="sr-only">{t("catalogSubcategoryLabel")}</DrawerTitle>
          {body}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideCloseButton
        onOpenAutoFocus={(e) => e.preventDefault()}
        overlayClassName="bg-black/50"
        className="w-[min(360px,calc(100vw-48px))] max-w-none gap-0 overflow-hidden rounded-2xl border border-[#E3E5E8] bg-white p-0 shadow-xl"
      >
        <DialogTitle className="sr-only">{t("catalogSubcategoryLabel")}</DialogTitle>
        {body}
      </DialogContent>
    </Dialog>
  );
};

export default SubcategoryModal;
