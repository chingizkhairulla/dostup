export type AppLanguage = 'ru' | 'kk' | 'en';

/** The text for the chosen interface language. */
export function tri(language: AppLanguage, ru: string, kk: string, en: string): string {
  return { ru, kk, en }[language];
}

/** For code outside React (upload and form errors). Russian is the app's default. */
export function currentLanguage(): AppLanguage {
  try {
    const value = localStorage.getItem('language');
    return value === 'kk' || value === 'en' ? value : 'ru';
  } catch {
    return 'ru';
  }
}
