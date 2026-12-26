import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useLanguage } from "@/contexts/LanguageContext";
import { useIsMobile } from "@/hooks/use-mobile";
import type { CatalogTopicItem } from "@/lib/catalog";
import { groupTopicsForCategory, normalizeTopicKey } from "@/lib/taxonomyData";
import { cn } from "@/lib/utils";

type TopicModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categorySlug: string;
  topics: CatalogTopicItem[];
  selectedTopic: string;
  onSelect: (topicName: string) => void;
};

const TopicModal = ({
  open,
  onOpenChange,
  categorySlug,
  topics,
  selectedTopic,
  onSelect,
}: TopicModalProps) => {
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const selectedKey = normalizeTopicKey(selectedTopic);

  const grouped = useMemo(() => {
    const sections = groupTopicsForCategory(categorySlug, topics, language);
    const q = normalizeTopicKey(query);
    if (!q) return sections;
    return sections
      .map((section) => ({
        ...section,
        items: section.items.filter(({ item, label }) => {
          const haystack = `${label.text} ${item.name} ${section.title}`.toLowerCase();
          return haystack.includes(q) || normalizeTopicKey(haystack).includes(q);
        }),
      }))
      .filter((section) => section.items.length > 0);
  }, [categorySlug, topics, language, query]);

  const body = (
    <div className="flex max-h-[70vh] flex-col">
      <div className="px-5 pt-4 pb-3">
        <h2 className="text-center text-lg font-semibold text-[#1F2328]">{t("catalogTopicLabel")}</h2>
        <div className="relative mt-3">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9AA0A6]"
            aria-hidden
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("catalogFindPlaceholder")}
            aria-label={t("catalogFindPlaceholder")}
            type="search"
            autoComplete="off"
            className="h-10 w-full rounded-xl border border-[#E3E5E8] bg-[#F6F7F8] pl-10 pr-3 text-sm text-[#1F2328] outline-none transition-colors placeholder:text-[#9AA0A6] focus:border-[#D1D5DB] focus:bg-white"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 pb-5">
        {grouped.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#6B7280]">{t("catalogNothingFound")}</p>
        ) : (
          <div className="space-y-4">
            {grouped.map((section) => (
              <div key={section.id} className="space-y-2">
                <h3 className="text-sm font-medium text-[#6B7280]">{section.title}</h3>
                <div className="flex flex-wrap gap-2">
                  {section.items.map(({ item, label }) => {
                    const isSelected =
                      selectedKey !== "" &&
                      normalizeTopicKey(item.normalized_name || item.name) === selectedKey;
                    return (
                      <button
                        key={item.normalized_name}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          onSelect(isSelected ? "" : item.name);
                          onOpenChange(false);
                        }}
                        className={cn(
                          "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors focus-ring",
                          isSelected
                            ? "border-[#FF6B00]/30 bg-[#FFF0E6] text-[#FF6B00]"
                            : "border-[#E3E5E8] bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                        )}
                      >
                        <span className="truncate">{label.full}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="rounded-t-2xl border-[#E3E5E8] bg-white pb-[env(safe-area-inset-bottom)] [&>div:first-child]:mt-2.5 [&>div:first-child]:h-1 [&>div:first-child]:w-10 [&>div:first-child]:bg-[#D1D5DB]"
          overlayClassName="bg-black/50"
        >
          <DrawerTitle className="sr-only">{t("catalogTopicLabel")}</DrawerTitle>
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
        className="w-[min(560px,calc(100vw-48px))] max-w-none gap-0 overflow-hidden rounded-2xl border border-[#E3E5E8] bg-white p-0 shadow-xl"
      >
        <DialogTitle className="sr-only">{t("catalogTopicLabel")}</DialogTitle>
        {body}
      </DialogContent>
    </Dialog>
  );
};

export default TopicModal;
