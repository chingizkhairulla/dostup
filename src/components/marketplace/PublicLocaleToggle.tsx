import { ChevronDown, Globe } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { languageOptions } from "@/lib/translations";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const PublicLocaleToggle = () => {
  const { language, setLanguage, t } = useLanguage();

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${t("languageSwitcherLabel")}: ${language.toUpperCase()}`}
          className={cn(
            "group inline-flex shrink-0 items-center justify-center",
            "h-11 gap-1.5 rounded-lg px-2",
            "text-sm font-medium text-foreground",
            "transition-colors hover:bg-muted",
            "data-[state=open]:bg-muted",
            "focus-ring",
          )}
        >
          <Globe
            className="h-[18px] w-[18px]"
            strokeWidth={1.75}
            aria-hidden="true"
          />

          <span>{language.toUpperCase()}</span>

          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 text-muted-foreground",
              "transition-transform duration-200",
              "group-data-[state=open]:rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="center"
        side="bottom"
        sideOffset={6}
        collisionPadding={12}
        className="min-w-0 w-max rounded-xl border-border p-1.5 shadow-lg"
      >
        {languageOptions.map(({ code, label }) => {
          const isSelected = language === code;

          return (
            <DropdownMenuItem
              key={code}
              lang={code}
              aria-current={isSelected ? "true" : undefined}
              onSelect={() => {
                if (!isSelected) {
                  setLanguage(code);
                }
              }}
              className={cn(
                "min-h-11 cursor-pointer rounded-lg px-3 py-2",
                "text-sm transition-colors md:min-h-9",
                isSelected
                  ? "bg-[#FF6B00]/10 font-medium text-foreground focus:bg-[#FF6B00]/10 focus:text-foreground"
                  : "bg-transparent text-foreground hover:bg-muted focus:bg-muted focus:text-foreground",
              )}
            >
              {label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default PublicLocaleToggle;