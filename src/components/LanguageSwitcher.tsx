import { useLanguage } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import { languageOptions } from "@/lib/translations";

const LanguageSwitcher = () => {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div role="group" aria-label={t("languageSwitcherLabel")} className="flex flex-wrap gap-2">
      {languageOptions.map(({ code, label }) => (
        <Button
          key={code}
          type="button"
          lang={code}
          aria-pressed={language === code}
          variant={language === code ? "default" : "outline"}
          size="sm"
          onClick={() => setLanguage(code)}
          className="flex-1"
        >
          {label}
        </Button>
      ))}
    </div>
  );
};

export default LanguageSwitcher;
