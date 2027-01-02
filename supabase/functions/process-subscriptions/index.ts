import { json, optionsResponse } from '../_shared/http.ts'
import { accountLanguage } from '../_shared/accountLanguage.ts'
import { renewalEmailHtml, renewalText } from '../_shared/notificationTexts.ts'
import type { Language, LocalizedPush } from '../_shared/pushText.ts'
import { serviceClient } from '../_shared/session.ts'
import { subscriptionGrantsAccess, type SubscriptionRow } from '../_shared/subscription.ts'
import { appBaseUrl, sendTransactionalEmail } from '../_shared/transactional-email.ts'
import { processTrialsAndWaitlists, releaseSeats } from '../_shared/trial.ts'
import { isInternalRequest } from '../_shared/internal.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

async function buyerContact(
  supabase: ReturnType<typeof serviceClient>,
  profileId: string,
): Promise<{ email: string; language: Language } | null> {
  const { data: profile } = await supabase
    .from('profiles')
    .select('auth_user_id')
    .eq('id', profileId)
    .maybeSingle()
  if (!profile?.auth_user_id) return null
  const { data, error } = await supabase.auth.admin.getUserById(profile.auth_user_id)
  if (error || !data.user?.email) return null
  return { email: data.user.email, language: await accountLanguage(supabase, profile.auth_user_id) ?? 'ru' }
}

async function sendRenewalPush(
  supabase: ReturnType<typeof serviceClient>,
  profileId: string,
  localized: LocalizedPush,
  productId: string,
): Promise<void> {
  const { error } = await supabase.functions.invoke('send-push-notification', {
    body: {
      userId: profileId,
      localized,
      data: { type: 'subscription_renewal', productId },
      targetRole: 'student',
    },
  })
  if (error) console.error('renewal push failed', error)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  if (!(await isInternalRequest(req))) return json({ error: 'Unauthorized' }, 401)

  try {
    const supabase = serviceClient()
    const now = new Date()
    const today = now.toISOString().slice(0, 10)
    const reminderDate = new Date(now)
    reminderDate.setDate(reminderDate.getDate() + 3)
    const reminderDay = reminderDate.toISOString().slice(0, 10)

    let remindersSent = 0
    let expired = 0

    const { data: reminderCandidates, error: reminderError } = await supabase
      .from('subscriptions')
      .select('id, product_id, buyer_profile_id, current_period_end, status')
      .eq('status', 'active')
      .is('renewal_reminder_sent_at', null)
      .gte('current_period_end', `${reminderDay}T00:00:00.000Z`)
      .lt('current_period_end', `${reminderDay}T23:59:59.999Z`)

    if (reminderError) throw reminderError

    const baseUrl = appBaseUrl()

    for (const sub of (reminderCandidates ?? []) as Pick<
      SubscriptionRow,
      'id' | 'product_id' | 'buyer_profile_id' | 'current_period_end'
    >[]) {
      const { data: product } = await supabase
        .from('products')
        .select('id, title, slug')
        .eq('id', sub.product_id)
        .maybeSingle()
      if (!product) continue

      const paymentUrl = `${baseUrl}/checkout/${encodeURIComponent(product.slug || product.id)}`
      const text = renewalText(product.title, sub.current_period_end)

      await sendRenewalPush(supabase, sub.buyer_profile_id, text, sub.product_id)

      const buyer = await buyerContact(supabase, sub.buyer_profile_id)
      if (buyer) {
        await sendTransactionalEmail({
          to: buyer.email,
          subject: text[buyer.language].title,
          html: renewalEmailHtml(product.title, sub.current_period_end, paymentUrl, buyer.language),
        })
      }

      await supabase
        .from('subscriptions')
        .update({ renewal_reminder_sent_at: now.toISOString() })
        .eq('id', sub.id)

      remindersSent++
    }

    const { data: expiring, error: expireError } = await supabase
      .from('subscriptions')
      .select('id, product_id')
      .eq('status', 'active')
      .lte('current_period_end', now.toISOString())

    if (expireError) throw expireError

    if (expiring?.length) {
      const { error: updateError } = await supabase
        .from('subscriptions')
        .update({ status: 'past_due' })
        .in('id', expiring.map((r: { id: string }) => r.id))
      if (updateError) throw updateError
      expired = expiring.length
      // Seats of subscriptions that ran out go to the waiting lists.
      for (const productId of new Set(expiring.map((r: { product_id: string }) => r.product_id))) {
        await releaseSeats(supabase, productId)
      }
    }

    const trials = await processTrialsAndWaitlists(supabase)

    return new Response(
      JSON.stringify({
        ok: true,
        remindersSent,
        expired,
        ...trials,
        processedAt: now.toISOString(),
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  } catch (error) {
    console.error('process-subscriptions error', error)
    return json({ error: error instanceof Error ? error.message : 'Internal error' }, 500)
  }
})
