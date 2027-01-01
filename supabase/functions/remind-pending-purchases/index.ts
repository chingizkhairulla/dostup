import { json, optionsResponse } from '../_shared/http.ts'
import { isInternalRequest } from '../_shared/internal.ts'
import { resolveProfileDisplayName } from '../_shared/notifications.ts'
import { pushToSeller } from '../_shared/sellerPush.ts'
import { serviceClient } from '../_shared/session.ts'

const HOUR = 60 * 60 * 1000
const REMINDER_DELAYS = [HOUR, 5 * HOUR]

type Purchase = {
  id: string
  product_id: string | null
  buyer_profile_id: string | null
  simple_user_id: string | null
  seller_notified_at: string
  seller_reminders_sent: number
  product: { creator_account_id: string | null; title?: string | null } | null
}

const remindersDue = (notifiedAt: string) => {
  const waited = Date.now() - new Date(notifiedAt).getTime()
  return REMINDER_DELAYS.filter((delay) => waited >= delay).length
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (!(await isInternalRequest(req))) return json({ error: 'Unauthorized' }, 401)

  try {
    const supabase = serviceClient()
    const { data, error } = await supabase
      .from('simple_purchases')
      .select('id, product_id, buyer_profile_id, simple_user_id, seller_notified_at, seller_reminders_sent, product:products(creator_account_id, title)')
      .eq('status', 'pending')
      .lt('seller_reminders_sent', REMINDER_DELAYS.length)
      .lte('seller_notified_at', new Date(Date.now() - REMINDER_DELAYS[0]).toISOString())
    if (error) return json({ error: error.message }, 500)

    let sent = 0
    for (const purchase of (data ?? []) as unknown as Purchase[]) {
      const seller = purchase.product?.creator_account_id
      const due = remindersDue(purchase.seller_notified_at)
      if (!seller || due <= purchase.seller_reminders_sent) continue
      const { data: claimed } = await supabase
        .from('simple_purchases')
        .update({ seller_reminders_sent: due })
        .eq('id', purchase.id)
        .eq('status', 'pending')
        .eq('seller_notified_at', purchase.seller_notified_at)
        .eq('seller_reminders_sent', purchase.seller_reminders_sent)
        .select('id')
      if (!claimed?.length) continue

      const buyerInfo = await resolveProfileDisplayName(supabase, purchase.buyer_profile_id)
      const ok = await pushToSeller(supabase, seller, {
        purchaseId: purchase.id,
        productId: purchase.product_id,
        productTitle: purchase.product?.title ?? '',
        buyerName: buyerInfo.name,
        buyerNickname: buyerInfo.nickname,
        reminderStep: due,
      })
      if (ok) {
        sent++
      } else {
        await supabase
          .from('simple_purchases')
          .update({ seller_reminders_sent: purchase.seller_reminders_sent })
          .eq('id', purchase.id)
          .eq('seller_notified_at', purchase.seller_notified_at)
      }
    }
    return json({ sent })
  } catch (e) {
    console.error('remind-pending-purchases error', e)
    return json({ error: 'Internal error' }, 500)
  }
})
