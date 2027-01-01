import { createContext, useContext, useCallback, useState, useEffect, ReactNode } from "react";
import { Language, resolveLanguage, translate, TranslationKey } from "@/lib/translations";
import { LANGUAGE_CHOICE_KEY } from "@/lib/accountLanguage";

interface LanguageContextType {
  language: Language;
  /** The person picked a language: it is also saved to their account (AccountLanguageSync). */
  setLanguage: (lang: Language) => void;
  /** Shows a language without counting it as the person's choice. */
  adoptLanguage: (lang: Language) => void;
  /** Grows with every choice, so the choice can be sent to the account. */
  choices: number;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
};

interface LanguageProviderProps {
  children: ReactNode;
}

export const LanguageProvider = ({ children }: LanguageProviderProps) => {
  const [language, setLanguageState] = useState<Language>(() => {
    return resolveLanguage(localStorage.getItem("language"));
  });

  const [choices, setChoices] = useState(0);

  const adoptLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem("language", lang);
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    adoptLanguage(lang);
    localStorage.setItem(LANGUAGE_CHOICE_KEY, lang);
    setChoices((count) => count + 1);
  }, [adoptLanguage]);

  const t = (key: TranslationKey, params?: Record<string, string | number>): string => {
    let text: string = translate(language, key);
    
    if (params) {
      Object.entries(params).forEach(([paramKey, value]) => {
        text = text.replace(`{${paramKey}}`, String(value));
      });
    }
    
    return text;
  };

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, adoptLanguage, choices, t }}>
      {children}
    </LanguageContext.Provider>
  );
};
