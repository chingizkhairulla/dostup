import { Fragment } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { languageOptions } from "@/lib/translations";
import { cn } from "@/lib/utils";

const PublicLocaleToggle = () => {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div
      role="group"
      aria-label={t("languageSwitcherLabel")}
      className="flex items-center gap-1 max-[379px]:gap-0.5 text-[13px] font-medium text-[#6B7280]"
    >
      {languageOptions.map(({ code, label }, index) => (
        <Fragment key={code}>
          {index > 0 && <span aria-hidden>/</span>}
          <button
            type="button"
            lang={code}
            aria-label={label}
            aria-pressed={language === code}
            onClick={() => setLanguage(code)}
            className={cn(
              "rounded-md px-1 py-1 uppercase focus-ring",
              language === code ? "text-foreground" : "hover:text-foreground",
            )}
          >
            {code}
          </button>
        </Fragment>
      ))}
    </div>
  );
};

export default PublicLocaleToggle;
