export const LANGUAGES = ['ru', 'kk', 'en'] as const
export type Language = (typeof LANGUAGES)[number]
export type PushText = { title: string; body: string }
export type LocalizedPush = Record<Language, PushText>

export function toLanguage(value: unknown): Language {
  return LANGUAGES.find((language) => language === value) ?? 'ru'
}

export function parseLocalizedPush(value: unknown): LocalizedPush | null {
  if (!value || typeof value !== 'object') return null
  const texts = value as Partial<LocalizedPush>
  return LANGUAGES.every((language) => texts[language]?.title && texts[language]?.body) ? texts as LocalizedPush : null
}
