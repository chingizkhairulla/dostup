import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface Props {
  value: string;
  onChange: (v: string) => void;
  resultCount?: number;
  className?: string;
}

const MaterialsSearchBar = ({ value, onChange, resultCount, className }: Props) => {
  const { t } = useLanguage();
  return (
    <div className={className}>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t("materialsSearchByTitle")}
          aria-label={t("materialsSearchByTitle")}
          className="pl-9 pr-9"
        />
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onChange("")}
            aria-label={t("materialsClearSearch")}
            className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
          >
            <X className="w-4 h-4" />
          </Button>
        )}
      </div>
      {value.trim() && typeof resultCount === "number" && (
        <p className="text-xs text-muted-foreground mt-1.5">
          {t("materialsResultsCount", { count: resultCount })}
        </p>
      )}
    </div>
  );
};

export default MaterialsSearchBar;