// Seller push texts, pure (no Deno): shared by the functions and the app's tests.
import type { Language, LocalizedPush } from './pushText.ts'

const BODY: Record<Language, string> = {
  ru: 'Проверьте оплату и подтвердите покупку',
  kk: 'Төлемді тексеріп, сатып алуды растаңыз',
  en: 'Check the payment and confirm the purchase',
}

const withBody = (titles: Record<Language, string>): LocalizedPush => ({
  ru: { title: titles.ru, body: BODY.ru },
  kk: { title: titles.kk, body: BODY.kk },
  en: { title: titles.en, body: BODY.en },
})

/**
 * A receipt waits for the seller. A teacher («Преподаватель») reads
 * «Новая покупка! / Новый ученик прикрепил чек — {продукт}».
 */
export function newBuyerText(opts: { tutor?: boolean; product?: string | null } = {}): LocalizedPush {
  if (opts.tutor) {
    const product = opts.product?.trim()
    const tail = product ? ` — ${product}` : ''
    return {
      ru: { title: 'Новая покупка!', body: `Новый ученик прикрепил чек${tail}` },
      kk: { title: 'Жаңа сатып алу!', body: `Жаңа оқушы чек тіркеді${tail}` },
      en: { title: 'New purchase!', body: `A new student attached a receipt${tail}` },
    }
  }
  return withBody({
    ru: 'Новый покупатель ждёт доступ',
    kk: 'Жаңа сатып алушы қолжетімділікті күтуде',
    en: 'A new buyer is waiting for access',
  })
}

export function waitingBuyersText(count: number, tutor = false): LocalizedPush {
  if (count <= 1 && tutor) {
    return withBody({
      ru: 'Ученик всё ещё ждёт доступ',
      kk: 'Оқушы қолжетімділікті әлі күтуде',
      en: 'A student is still waiting for access',
    })
  }
  return withBody(count > 1
    ? {
      ru: `Всё ещё ждут доступ: ${count}`,
      kk: `Қолжетімділікті әлі күтуде: ${count}`,
      en: `Still waiting for access: ${count}`,
    }
    : {
      ru: 'Покупатель всё ещё ждёт доступ',
      kk: 'Сатып алушы қолжетімділікті әлі күтуде',
      en: 'A buyer is still waiting for access',
    })
}
