import { useLanguage } from "@/contexts/LanguageContext";
import { translations, type TranslationKey } from "@/lib/translations";
import { useSellerMode } from "@/hooks/useSellerMode";

/**
 * A seller's text in the mode of the profile in use: «Преподаватель» reads the `…Tutor` variant
 * («ученик») where there is one; «Курсы и коучинг» and schools read the plain key («покупатель»).
 */
export function useSellerText() {
  const { t } = useLanguage();
  const mode = useSellerMode();
  return (key: TranslationKey) => {
    const tutorKey = `${key}Tutor`;
    return mode === "tutor" && tutorKey in translations.ru ? t(tutorKey as TranslationKey) : t(key);
  };
}
