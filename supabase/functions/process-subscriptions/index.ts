import { json, optionsResponse } from '../_shared/http.ts'
import { serviceClient } from '../_shared/session.ts'
import { subscriptionGrantsAccess, type SubscriptionRow } from '../_shared/subscription.ts'
import { appBaseUrl, sendTransactionalEmail } from '../_shared/transactional-email.ts'
import { processTrialsAndWaitlists, releaseSeats } from '../_shared/trial.ts'
import { isInternalRequest } from '../_shared/internal.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function formatDateRu(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso))
}

async function buyerEmailByAuthUser(
  supabase: ReturnType<typeof serviceClient>,
  authUserId: string | null,
): Promise<string | null> {
  if (!authUserId) return null
  const { data, error } = await supabase.auth.admin.getUserById(authUserId)
  if (error || !data.user?.email) return null
  return data.user.email
}

async function sendRenewalPush(
  supabase: ReturnType<typeof serviceClient>,
  profileId: string,
  title: string,
  body: string,
  productId: string,
): Promise<void> {
  const { error } = await supabase.functions.invoke('send-push-notification', {
    body: {
      userId: profileId,
      title,
      body,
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
      const { data: buyerProfile } = await supabase
        .from('profiles')
        .select('id, auth_user_id')
        .eq('id', sub.buyer_profile_id)
        .maybeSingle()
      if (!buyerProfile) continue

      const { data: product } = await supabase
        .from('products')
        .select('id, title, slug')
        .eq('id', sub.product_id)
        .maybeSingle()
      if (!product) continue

      const paymentUrl = `${baseUrl}/checkout/${encodeURIComponent(product.slug || product.id)}`
      const endLabel = formatDateRu(sub.current_period_end)
      const title = 'Скоро продление подписки'
      const body = `${product.title}: оплатите следующий период до ${endLabel}`

      await sendRenewalPush(supabase, sub.buyer_profile_id, title, body, sub.product_id)

      const email = await buyerEmailByAuthUser(supabase, buyerProfile.auth_user_id)
      if (email) {
        await sendTransactionalEmail({
          to: email,
          subject: title,
          html: `
            <p>Здравствуйте!</p>
            <p>Подписка на «${product.title}» заканчивается ${endLabel}.</p>
            <p>Оплатите следующий период, чтобы сохранить доступ:</p>
            <p><a href="${paymentUrl}">${paymentUrl}</a></p>
            <p>Доступ продолжается, пока вы оплачиваете подписку.</p>
          `,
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
