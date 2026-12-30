import { expectEqual } from './fakeDatabase.ts'
import { parseLocalizedPush, toLanguage } from './pushText.ts'
import { newBuyerText, waitingBuyersText } from './sellerPush.ts'

Deno.test('unknown languages fall back to Russian', () => {
  expectEqual(['ru', 'kk', 'en', 'de', undefined].map(toLanguage), ['ru', 'kk', 'en', 'ru', 'ru'], 'languages')
})

Deno.test('seller texts exist in every language', () => {
  for (const text of [newBuyerText(), waitingBuyersText(1), waitingBuyersText(3)]) {
    expectEqual(parseLocalizedPush(text), text, text.ru.title)
  }
})

Deno.test('a text without one of the languages is not used', () => {
  const { ru, kk } = newBuyerText()
  expectEqual(parseLocalizedPush({ ru, kk }), null, 'without English')
})

Deno.test('localized push allows empty body when all titles are present', () => {
  const value = {
    ru: { title: 'Покупатель Асель Ж. удалил(а) профиль', body: '' },
    kk: { title: 'Сатып алушы Асель Ж. профилін жойды', body: '' },
    en: { title: 'Buyer Асель Ж. deleted their profile', body: '' },
  }
  expectEqual(parseLocalizedPush(value), value, 'empty body allowed')
})
