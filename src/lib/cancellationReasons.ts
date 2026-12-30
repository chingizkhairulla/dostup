import type { Language } from "@/lib/translations";

// Picked reasons are stored as text, in the language of the person who picked them.
// The same list for pushes: supabase/functions/_shared/notificationTexts.ts
const REASONS: Record<Language, string>[] = [
  { ru: "Изменились планы", kk: "Жоспарлар өзгерді", en: "Plans changed" },
  { ru: "Стало плохо", kk: "Жаман болды", en: "Feeling unwell" },
  { ru: "Семейные обстоятельства", kk: "Отбасылық жағдайлар", en: "Family circumstances" },
  { ru: "Поменялся график", kk: "Кестем өзгерді", en: "My schedule changed" },
  { ru: "Хочу перенести запись", kk: "Жазбаны ауыстырғым келеді", en: "Want to reschedule" },
  { ru: "Не могу перенести", kk: "Ауыстыра алмаймын", en: "Can't reschedule" },
];

/** A picked reason in the reader's language; the person's own words stay as written. */
export const reasonText = (reason: string, language: Language): string =>
  REASONS.find((known) => Object.values(known).includes(reason))?.[language] ?? reason;

/** The server puts "Ученик" where the name is unknown. */
export const studentName = (name: string | null | undefined, language: Language): string =>
  name && name !== "Ученик" ? name : { ru: "Ученик", kk: "Оқушы", en: "Student" }[language];
