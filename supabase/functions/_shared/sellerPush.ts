import { getServiceKey } from './keys.ts'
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

export function newBuyerText(): LocalizedPush {
  return withBody({
    ru: 'Новый покупатель ждёт доступ',
    kk: 'Жаңа сатып алушы қолжетімділікті күтуде',
    en: 'A new buyer is waiting for access',
  })
}

export function waitingBuyersText(count: number): LocalizedPush {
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

export async function pushToSeller(creatorAccountId: string, localized: LocalizedPush, purchaseId: string): Promise<boolean> {
  const serviceKey = getServiceKey()
  try {
    const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push-notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
      body: JSON.stringify({ targetRole: 'creator', creatorAccountId, localized, data: { type: 'payment', purchaseId } }),
    })
    if (!response.ok) console.error('seller push failed', response.status)
    return response.ok
  } catch (error) {
    console.error('seller push failed', error)
    return false
  }
}

export async function pushNewSellerMessage(buyerProfileId: string, threadId: string): Promise<boolean> {
  const serviceKey = getServiceKey()
  const localized: LocalizedPush = {
    ru: { title: 'Новое сообщение', body: 'Продавец отправил вам сообщение' },
    kk: { title: 'Жаңа хабарлама', body: 'Сатушы сізге хабарлама жіберді' },
    en: { title: 'New message', body: 'Your seller sent you a message' },
  }
  try {
    const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push-notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
      body: JSON.stringify({ userId: buyerProfileId, localized, data: { type: 'message', threadId } }),
    })
    if (!response.ok) console.error('buyer message push failed', response.status)
    return response.ok
  } catch (error) {
    console.error('buyer message push failed', error)
    return false
  }
}
