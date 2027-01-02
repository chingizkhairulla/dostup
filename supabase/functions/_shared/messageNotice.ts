import type { Language, LocalizedPush } from './pushText.ts'

/** The start of a message for a notification: one line, at most `max` characters, cut with «…». */
export function messagePreview(text: string, max = 100): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}

const TITLE: Record<Language, string> = { ru: 'Новое сообщение', kk: 'Жаңа хабарлама', en: 'New message' }
const SUPPORT: Record<Language, string> = { ru: 'Поддержка', kk: 'Қолдау', en: 'Support' }

/**
 * «Новое сообщение — {имя}: {начало текста}», or from «Поддержка»: the bell's row (kind + params,
 * shown in the reader's language) and the push in every language.
 */
export function messageNotice(from: { name: string } | 'support', preview: string) {
  const support = from === 'support'
  const name = support ? '' : from.name.trim()
  const line = (language: Language) => {
    const who = support ? SUPPORT[language] : name
    return who ? `${who}: ${preview}` : preview
  }
  const localized = Object.fromEntries(
    (['ru', 'kk', 'en'] as Language[]).map((language) => [language, { title: TITLE[language], body: line(language) }]),
  ) as LocalizedPush
  return {
    kind: support ? 'support_message' : 'new_message',
    title: TITLE.ru,
    body: line('ru'),
    params: (support ? { text: preview } : { name, text: preview }) as Record<string, string>,
    localized,
  }
}
