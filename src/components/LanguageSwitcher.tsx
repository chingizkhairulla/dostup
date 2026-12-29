import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { Button } from "@/components/ui/button";
import { languageOptions } from "@/lib/translations";

const LanguageSwitcher = () => {
  const { language, setLanguage, adoptLanguage, t } = useLanguage();
  // A moderator has no account to save the language to: it stays on this device.
  const { sessionToken } = useSimpleAuth();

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
          onClick={() => (sessionToken ? setLanguage : adoptLanguage)(code)}
          className="flex-1"
        >
          {label}
        </Button>
      ))}
    </div>
  );
};

export default LanguageSwitcher;
