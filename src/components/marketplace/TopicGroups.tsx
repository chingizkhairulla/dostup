import { useMemo } from "react";
import { Search } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { CatalogTopicItem } from "@/lib/catalog";
import { groupTopicsForCategory, normalizeTopicKey } from "@/lib/taxonomyData";
import { cn } from "@/lib/utils";

type TopicSearchFieldProps = {
  value: string;
  onChange: (value: string) => void;
};

export const TopicSearchField = ({ value, onChange }: TopicSearchFieldProps) => {
  const { t } = useLanguage();
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9AA0A6]"
        aria-hidden
      />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("catalogFindPlaceholder")}
        aria-label={t("catalogFindPlaceholder")}
        type="search"
        autoComplete="off"
        className="h-10 w-full rounded-xl border border-[#E3E5E8] bg-[#F6F7F8] pl-10 pr-3 text-base sm:text-sm text-[#1F2328] outline-none transition-colors placeholder:text-[#9AA0A6] focus:border-[#FF6B00] focus:bg-white focus:ring-1 focus:ring-[#FF6B00]"
      />
    </div>
  );
};

type TopicGroupsProps = {
  categorySlug: string;
  topics: CatalogTopicItem[];
  query: string;
  selectedTopic: string;
  onSelect: (topicName: string) => void;
};

const TopicGroups = ({ categorySlug, topics, query, selectedTopic, onSelect }: TopicGroupsProps) => {
  const { t, language } = useLanguage();
  const selectedKey = normalizeTopicKey(selectedTopic);

  const sections = useMemo(() => {
    const all = groupTopicsForCategory(categorySlug, topics, language);
    const q = normalizeTopicKey(query);
    if (!q) return all;
    return all
      .map((section) => ({
        ...section,
        items: section.items.filter(({ item, label }) => {
          const haystack = `${label.text} ${item.name} ${section.title}`.toLowerCase();
          return haystack.includes(q) || normalizeTopicKey(haystack).includes(q);
        }),
      }))
      .filter((section) => section.items.length > 0);
  }, [categorySlug, topics, language, query]);

  if (sections.length === 0) {
    return <p className="py-8 text-center text-sm text-[#6B7280]">{t("catalogNothingFound")}</p>;
  }

  return (
    <div className="space-y-4">
      {sections.map((section) => (
        <div key={section.id} className="space-y-2">
          <h3 className="text-sm font-medium text-[#6B7280]">{section.title}</h3>
          <div className="flex flex-wrap gap-2">
            {section.items.map(({ item, label }) => {
              const isSelected =
                selectedKey !== "" && normalizeTopicKey(item.normalized_name || item.name) === selectedKey;
              return (
                <button
                  key={item.normalized_name}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelect(isSelected ? "" : item.name)}
                  className={cn(
                    "inline-flex h-9 max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
                    isSelected
                      ? "border-[#FF6B00]/30 bg-[#FFF0E6] text-[#FF6B00]"
                      : "border-[#E3E5E8] bg-white text-[#6B7280] [@media(hover:hover)]:hover:bg-[#F3F4F6] [@media(hover:hover)]:hover:text-[#1F2328]",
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
  );
};

export default TopicGroups;
