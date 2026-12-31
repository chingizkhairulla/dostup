import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLanguage } from "@/contexts/LanguageContext";
import { useIsMobile } from "@/hooks/use-mobile";
import type { ProductFormat } from "@/lib/catalog";
import { cn } from "@/lib/utils";

const FORMAT_OPTIONS = [
  { value: "any", emoji: "🎭", labelKey: "catalogFormatAny" },
  { value: "online", emoji: "🌐", labelKey: "catalogFormatOnline" },
  { value: "offline", emoji: "📍", labelKey: "catalogFormatOffline" },
] as const;

type FormatSelectorProps = {
  value: ProductFormat;
  onChange: (value: ProductFormat) => void;
};

const FormatSelector = ({ value, onChange }: FormatSelectorProps) => {
  const { t } = useLanguage();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);

  const current = FORMAT_OPTIONS.find((item) => item.value === value) ?? FORMAT_OPTIONS[0];

  const handleSelect = (next: ProductFormat) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <>
      <div className="h-8 w-px shrink-0 bg-[#E3E5E8]" aria-hidden />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-label={`${t("catalogFormatLabel")} ${t(current.labelKey)}`}
            className="flex shrink-0 self-stretch items-center gap-1.5 whitespace-nowrap rounded-r-[10px] px-3 sm:px-5 text-[15px] font-medium text-[#1F2328] outline-none hover:bg-[#EDEEF0] focus-visible:bg-[#EDEEF0] focus-visible:outline-none motion-safe:transition-colors"
          >
            {!isMobile && <span className="text-[#6B7280]">{t("catalogFormatLabel")}</span>}
            <span aria-hidden>{current.emoji}</span>
            <ChevronDown
              className={cn(
                "h-4 w-4 text-[#6B7280] motion-safe:transition-transform",
                open && "rotate-180",
              )}
              aria-hidden
            />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={8}
          className="w-44 rounded-xl border border-[#E3E5E8] bg-white p-1.5 shadow-lg"
        >
          <ul role="listbox" aria-label={t("catalogFormatLabel")} className="flex flex-col gap-0.5">
            {FORMAT_OPTIONS.map((option) => {
              const selected = option.value === value;
              return (
                <li key={option.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => handleSelect(option.value)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
                      selected
                        ? "bg-[#FFF0E6] text-[#FF6B00]"
                        : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                    )}
                  >
                    <span aria-hidden>{option.emoji}</span>
                    <span className="truncate">{t(option.labelKey)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </PopoverContent>
      </Popover>
    </>
  );
};

export default FormatSelector;
