import { expectEqual } from './fakeDatabase.ts'
import { parseLocalizedPush, toLanguage } from './pushText.ts'
import { newBuyerText, waitingBuyersText } from './sellerPush.ts'

Deno.test('unknown languages fall back to Russian', () => {
  expectEqual(['ru', 'kk', 'en', 'de', undefined].map(toLanguage), ['ru', 'kk', 'en', 'ru', 'ru'], 'languages')
})

Deno.test('seller texts exist in every language', () => {
  for (const text of [newBuyerText('Айжан', 'Python'), waitingBuyersText(1, 'Айжан', 'Python')]) {
    expectEqual(parseLocalizedPush(text), text, text.ru.title)
  }
})

Deno.test('a text without one of the languages is not used', () => {
  const { ru, kk } = newBuyerText('Айжан', 'Python')
  expectEqual(parseLocalizedPush({ ru, kk }), null, 'without English')
})
