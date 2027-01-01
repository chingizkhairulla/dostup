import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendNotification } from './notifications.ts'
import type { Language, LocalizedPush } from './pushText.ts'

const TITLE: Record<Language, string> = {
  ru: 'Новый покупатель ждёт доступ',
  kk: 'Жаңа сатып алушы қолжетімділікті күтуде',
  en: 'New buyer waiting for access',
}

export function newBuyerText(person = '', product = ''): LocalizedPush {
  const body = [person, product].filter(Boolean).join(' · ') || product
  return {
    ru: { title: TITLE.ru, body },
    kk: { title: TITLE.kk, body },
    en: { title: TITLE.en, body },
  }
}

export function waitingBuyersText(_count: number, person = '', product = ''): LocalizedPush {
  return newBuyerText(person, product)
}

export async function pushToSeller(
  supabase: SupabaseClient,
  creatorAccountId: string,
  opts: { purchaseId: string; productId?: string | null; productTitle?: string; buyerName?: string; buyerNickname?: string; reminderStep?: number },
): Promise<boolean> {
  const eventKey = opts.reminderStep
    ? `pending_purchase:${opts.purchaseId}:${opts.reminderStep}`
    : `pending_purchase:${opts.purchaseId}:0`
  const result = await sendNotification(
    supabase,
    { creatorAccountId },
    {
      kind: 'pending_purchase',
      productId: opts.productId ?? null,
      eventKey,
      url: '/creator?tab=users&products=all',
      params: {
        product: opts.productTitle ?? '',
        name: opts.buyerName ?? '',
        nickname: opts.buyerNickname ?? '',
        purchaseId: opts.purchaseId,
      },
      data: { purchaseId: opts.purchaseId },
    },
  )
  return result.pushSent || result.inApp
}
