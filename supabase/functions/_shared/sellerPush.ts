import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getServiceKey } from './keys.ts'
import type { LocalizedPush } from './pushText.ts'

export { newBuyerText, waitingBuyersText } from './sellerPushText.ts'

/** Whether the seller account is a teacher («Преподаватель», account_type 'tutor'). */
export async function isTutorAccount(supabase: SupabaseClient, creatorAccountId: string): Promise<boolean> {
  const { data } = await supabase.from('creator_accounts').select('account_type').eq('id', creatorAccountId).maybeSingle()
  return data?.account_type === 'tutor'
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
