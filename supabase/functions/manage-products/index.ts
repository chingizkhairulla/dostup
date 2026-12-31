import { json, optionsResponse } from '../_shared/http.ts'
import { hasAllowedProductLinks } from '../_shared/links.ts'
import {
  CHECKOUT_COLUMNS,
  CREATOR_PRODUCT_COLUMNS,
  creatorOwnsProduct,
  creatorProductIds,
  resolveCaller,
  serviceClient,
  unauthorized,
  forbidden,
} from '../_shared/session.ts'
import { latestSubmissionsForPurchases, rejectPendingPurchase } from '../_shared/purchase.ts'
import { subscriptionGrantsAccess, type SubscriptionRow } from '../_shared/subscription.ts'
import { activeBuyerIds } from '../_shared/productBuyers.ts'
import { notify, releaseSeats, sendSellerMessage } from '../_shared/trial.ts'
import { fillLinkedPaymentDetails } from '../_shared/linkedPaymentDetails.ts'
import { serve } from '../_shared/serve.ts'

const EDITABLE_FIELDS = new Set([
  'title', 'headline', 'description', 'topic', 'faq', 'slug', 'media', 'image_url', 'video_url',
  'price', 'pricing_options', 'payment_type', 'recurring_interval', 'billing_period', 'access_duration_days',
  'reprice_renewals', 'kaspi_link', 'kaspi_phone', 'telegram_link', 'group_link_label',
  'category_id', 'subcategory_id', 'lesson_format', 'event_starts_at', 'capacity', 'has_schedule',
  'has_free_trial', 'trial_mode', 'trial_days', 'trial_button_text',
  'max_buyers', 'sales_closed', 'waitlist_auto_open', 'waitlist_pay_days',
  'is_active', 'is_published', 'is_paused', 'paused_message', 'materials_sort_mode',
  'welcome_message_enabled', 'welcome_message_text',
])

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const body = await req.json().catch(() => ({}))
    const action = String(body.action || '')
    const supabase = serviceClient()
    const caller = await resolveCaller(supabase, body)
    if (!caller) return unauthorized()

    if (action === 'list') {
      if (caller.kind === 'creator') {
        const { data, error } = await supabase
          .from('products')
          .select(CREATOR_PRODUCT_COLUMNS)
          .eq('creator_account_id', caller.accountId)
          .is('archived_at', null)
          .order('created_at', { ascending: false })
        if (error) return json({ error: error.message }, 500)
        return json({ products: await fillLinkedPaymentDetails(supabase, data ?? []) })
      }
      if (caller.role === 'teacher') {
        const { data: rows } = await supabase
          .from('product_teachers')
          .select('*, product:products!inner(*)')
          .is('product.archived_at', null)
          .eq('profile_id', caller.userId)
        return json({ products: (rows ?? []).map((r: { product: unknown }) => r.product).filter(Boolean) })
      }
      return forbidden()
    }

    if (action === 'get') {
      const id = String(body.id || body.productId || '')
      if (!id) return json({ error: 'Missing id' }, 400)
      const { data } = await supabase.from('products').select(CHECKOUT_COLUMNS).eq('id', id).is('archived_at', null).maybeSingle()
      if (!data) return json({ error: 'Not found' }, 404)
      if (caller.kind === 'creator' && data.creator_account_id !== caller.accountId) return forbidden()
      const [product] = await fillLinkedPaymentDetails(supabase, [data])
      return json({ product })
    }

    if (action === 'create') {
      if (caller.kind !== 'creator') return forbidden()
      const product = body.product && typeof body.product === 'object' ? body.product as Record<string, unknown> : null
      if (!product?.title) return json({ error: 'Missing title' }, 400)
      if (!product.category_id || !product.subcategory_id) {
        return json({ error: 'Missing category' }, 400)
      }
      if (!hasAllowedProductLinks(product)) return json({ error: 'Invalid link' }, 400)
      const { data, error } = await supabase
        .from('products')
        .insert({
          title: product.title,
          headline: product.headline || null,
          description: product.description || null,
          price: product.price || 0,
          kaspi_link: product.kaspi_link || null,
          telegram_link: product.telegram_link || null,
          has_schedule: product.has_schedule || false,
          is_active: product.is_active ?? true,
          // New products are always private; publishing is a separate, explicit step.
          is_published: false,
          image_url: product.image_url || null,
          video_url: product.video_url || null,
          media: Array.isArray(product.media) ? product.media : [],
          slug: product.slug || null,
          faq: product.faq ?? [],
          creator_id: caller.login,
          creator_account_id: caller.accountId,
          kaspi_phone: product.kaspi_phone ?? null,
          access_duration_days: product.access_duration_days ?? null,
          category_id: product.category_id,
          subcategory_id: product.subcategory_id,
          lesson_format: product.lesson_format ?? null,
          event_starts_at: product.event_starts_at ?? null,
          capacity: product.capacity ?? null,
          billing_period: product.billing_period ?? null,
          payment_type: product.payment_type ?? 'one_time',
          recurring_interval: product.recurring_interval ?? null,
          has_free_trial: product.has_free_trial ?? false,
          trial_days: product.trial_days ?? null,
          pricing_options: product.pricing_options ?? [],
          topic: product.topic ?? null,
          max_buyers: typeof product.max_buyers === 'number' && product.max_buyers >= 1 ? Math.floor(product.max_buyers) : null,
          trial_mode: product.trial_mode === 'lesson' || product.trial_mode === 'period' ? product.trial_mode : null,
          trial_button_text: typeof product.trial_button_text === 'string' ? product.trial_button_text.slice(0, 60) : null,
          welcome_message_enabled: product.welcome_message_enabled === true,
          welcome_message_text:
            typeof product.welcome_message_text === 'string' && product.welcome_message_text.trim()
              ? product.welcome_message_text.trim()
              : null,
        })
        .select()
        .single()
      if (error) return json({ error: error.message }, 500)
      return json({ product: data })
    }

    if (action === 'update') {
      if (caller.kind !== 'creator') return forbidden()
      const id = String(body.id || '')
      const input = body.updates && typeof body.updates === 'object' ? body.updates as Record<string, unknown> : null
      if (!id || !input) return json({ error: 'Bad input' }, 400)
      const updates = Object.fromEntries(Object.entries(input).filter(([field]) => EDITABLE_FIELDS.has(field)))
      if (!Object.keys(updates).length) return json({ error: 'Bad input' }, 400)
      if (!hasAllowedProductLinks(updates)) return json({ error: 'Invalid link' }, 400)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, id))) return forbidden()
      const expectedPrice = input.previousPrice
      const expectedUpdatedAt = input.previousUpdatedAt
      const { data: before } = await supabase.from('products').select('max_buyers').eq('id', id).maybeSingle()
      let query = supabase.from('products').update(updates).eq('id', id).is('archived_at', null)
      if (updates.reprice_renewals === true && typeof expectedPrice !== 'number') {
        return json({ error: 'Missing current price' }, 400)
      }
      if (typeof expectedPrice === 'number') query = query.eq('price', expectedPrice)
      if (typeof expectedUpdatedAt === 'string') query = query.eq('updated_at', expectedUpdatedAt)
      const { data, error } = await query.select().maybeSingle()
      if (error) return json({ error: error.message }, 500)
      if (!data) return json({ error: 'The product price has already changed' }, 409)
      // More seats than before (or no limit any more): offer them to the waiting list.
      if ('max_buyers' in updates && before && before.max_buyers != null &&
        (data.max_buyers == null || data.max_buyers > before.max_buyers)) {
        await releaseSeats(supabase, id)
      }
      return json({ product: data })
    }

    if (action === 'delete') {
      if (caller.kind !== 'creator') return forbidden()
      const id = String(body.id || body.productId || '')
      if (!id) return json({ error: 'Missing id' }, 400)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, id, { includeArchived: true }))) return forbidden()
      const { data: result, error } = await supabase.rpc('archive_product', { p_product_id: id })
      if (error) return json({ error: error.message }, 500)
      if (result === 'active_buyers') {
        return json({ error: 'Удалить продукт нельзя, пока есть активные пользователи', code: 'active_buyers' }, 409)
      }
      if (result !== 'archived') return json({ error: 'Not found' }, 404)
      return json({ ok: true })
    }

    if (action === 'delete_status') {
      if (caller.kind !== 'creator') return forbidden()
      const id = String(body.id || body.productId || '')
      if (!id) return json({ error: 'Missing id' }, 400)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, id))) return forbidden()
      const { data: product } = await supabase.from('products').select('sales_closed').eq('id', id).maybeSingle()
      const active = await activeBuyerIds(supabase, id)
      return json({ activeBuyers: active.length, salesClosed: Boolean(product?.sales_closed) })
    }

    if (action === 'set_sales_closed') {
      if (caller.kind !== 'creator') return forbidden()
      const id = String(body.id || body.productId || '')
      if (!id || typeof body.closed !== 'boolean') return json({ error: 'Bad input' }, 400)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, id))) return forbidden()
      const { error } = await supabase.from('products').update({ sales_closed: body.closed }).eq('id', id).is('archived_at', null)
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true, salesClosed: body.closed })
    }

    // "Ожидающие" (requests after a trial) and "Лист ожидания" for the seller's products.
    if (action === 'list_applications') {
      if (caller.kind !== 'creator') return forbidden()
      const ids = await creatorProductIds(supabase, caller.accountId)
      if (!ids.length) return json({ applications: [] })
      const { data, error } = await supabase
        .from('product_applications')
        .select('id, product_id, buyer_profile_id, status, applied_at, decided_at, pay_until')
        .in('product_id', ids)
        .in('status', ['pending', 'allowed', 'closed', 'payment_issue'])
        .order('applied_at', { ascending: true })
      if (error) return json({ error: error.message }, 500)
      const rows = (data ?? []) as { buyer_profile_id: string; product_id: string }[]
      const buyerIds = [...new Set(rows.map((r) => r.buyer_profile_id))]
      const { data: profiles } = buyerIds.length
        ? await supabase.from('profiles').select('id, display_name, avatar_url').in('id', buyerIds)
        : { data: [] }
      const byId = new Map(((profiles ?? []) as { id: string }[]).map((p) => [p.id, p]))
      const { data: pendingPurchases } = await supabase.from('simple_purchases')
        .select('id, product_id, buyer_profile_id, buyer_first_name, buyer_last_name').in('product_id', ids).eq('status', 'pending')
      const purchaseByBuyer = new Map(((pendingPurchases ?? []) as {
        id: string; product_id: string; buyer_profile_id: string; buyer_first_name?: string | null; buyer_last_name?: string | null
      }[]).map((p) => [`${p.product_id}:${p.buyer_profile_id}`, p]))
      return json({
        applications: rows.map((r) => {
          const profile = byId.get(r.buyer_profile_id) as { display_name?: string | null; avatar_url?: string | null } | undefined
          const purchase = purchaseByBuyer.get(`${r.product_id}:${r.buyer_profile_id}`)
          return {
            ...r,
            purchase_id: purchase?.id ?? null,
            name: [purchase?.buyer_first_name, purchase?.buyer_last_name].filter(Boolean).join(' ') || profile?.display_name || 'Покупатель',
            avatar_url: profile?.avatar_url ?? null,
          }
        }),
      })
    }

    if (action === 'decide_application') {
      if (caller.kind !== 'creator') return forbidden()
      const applicationId = String(body.applicationId || '')
      const decision = String(body.decision || '')
      if (!applicationId || !['allow', 'waitlist', 'close_payment', 'remove'].includes(decision)) {
        return json({ error: 'Bad input' }, 400)
      }
      const { data: app } = await supabase
        .from('product_applications')
        .select('id, product_id, buyer_profile_id, status')
        .eq('id', applicationId)
        .maybeSingle()
      if (!app) return json({ error: 'Not found' }, 404)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, app.product_id))) return forbidden()
      const { data: product } = await supabase.from('products').select('id, title').eq('id', app.product_id).maybeSingle()
      if (app.status === 'payment_issue' && decision !== 'remove') return json({ error: 'Confirm the purchase from the payment issue card' }, 409)
      const title = product?.title ?? ''
      const now = new Date().toISOString()

      if (decision === 'allow') {
        // Personal permission for this one buyer; a seat is taken only once they pay.
        await supabase
          .from('product_applications')
          .update({ status: 'allowed', decided_at: now, pay_until: null })
          .eq('id', app.id)
        await notify(supabase, { buyerProfileId: app.buyer_profile_id }, {
          productId: app.product_id,
          kind: 'payment_allowed',
          title: `Вам открыли оплату на ${title}`,
          body: 'Можете оплатить его в разделе "Покупки"',
          params: { product: title },
        })
        return json({ ok: true, status: 'allowed' })
      }

      if (decision === 'waitlist') {
        const message = typeof body.message === 'string' ? body.message.trim() : ''
        if (!message) return json({ error: 'Напишите сообщение' }, 400)
        await supabase
          .from('product_applications')
          .update({ status: 'closed', decided_at: now, pay_until: null })
          .eq('id', app.id)
        // Only a personal message from the seller, no notification from the platform.
        await sendSellerMessage(supabase, caller.accountId, app.buyer_profile_id, message.slice(0, 4000))
        return json({ ok: true, status: 'closed' })
      }

      if (decision === 'close_payment') {
        // Back to "Ожидающие", where the seller decides again.
        await supabase
          .from('product_applications')
          .update({ status: 'pending', decided_at: now, pay_until: null })
          .eq('id', app.id)
        return json({ ok: true, status: 'pending' })
      }

      if (app.status === 'payment_issue') {
        const rejected = await rejectPendingPurchase(supabase, app.product_id, app.buyer_profile_id, `creator:${caller.login}`)
        if (rejected.error) return json({ error: rejected.error }, 500)
        if (!rejected.ok) return json({ error: 'Payment is already closed' }, 409)
      }

      // remove: gone from the waiting list for good; the trial (if still on) ends with it.
      await supabase
        .from('product_applications')
        .update({ status: 'removed', decided_at: now, pay_until: null })
        .eq('id', app.id)
      await supabase
        .from('simple_purchases')
        // Marked as told: "Вас убрали из листа ожидания" below is the only notice they get.
        .update({ trial_ends_at: now, trial_end_notified_at: now })
        .eq('product_id', app.product_id)
        .eq('buyer_profile_id', app.buyer_profile_id)
        .eq('is_trial', true)
        .or(`trial_ends_at.is.null,trial_ends_at.gt."${now}"`)
      await notify(supabase, { buyerProfileId: app.buyer_profile_id }, {
        productId: app.product_id,
        kind: 'waitlist_removed',
        title: 'Вас убрали из листа ожидания',
        body: title,
        params: { product: title },
      })
      return json({ ok: true, status: 'removed' })
    }

    if (action === 'waitlist_settings') {
      if (caller.kind !== 'creator') return forbidden()
      const id = String(body.productId || '')
      if (!id || !(await creatorOwnsProduct(supabase, caller.accountId, id))) return forbidden()
      const updates: Record<string, unknown> = {}
      if (typeof body.autoOpen === 'boolean') updates.waitlist_auto_open = body.autoOpen
      if (body.payDays !== undefined) {
        const days = Math.floor(Number(body.payDays))
        if (!(days >= 1 && days <= 365)) return json({ error: 'Bad days' }, 400)
        updates.waitlist_pay_days = days
      }
      if (!Object.keys(updates).length) return json({ ok: true })
      const { error } = await supabase.from('products').update(updates).eq('id', id)
      if (error) return json({ error: error.message }, 500)
      // Switching it on may open payment right away if seats are already free.
      if (updates.waitlist_auto_open === true) await releaseSeats(supabase, id)
      return json({ ok: true })
    }

    // Platform notifications for the seller ("Места освободились…", "… вышел из листа ожидания").
    if (action === 'list_notifications') {
      if (caller.kind !== 'creator') return forbidden()
      const { data, error } = await supabase
        .from('app_notifications')
        .select('id, product_id, kind, title, body, params, created_at')
        .eq('creator_account_id', caller.accountId)
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) return json({ error: error.message }, 500)
      return json({ notifications: data ?? [] })
    }

    if (action === 'list_teachers') {
      const productId = String(body.productId || '')
      if (!productId) return json({ error: 'Missing productId' }, 400)
      if (caller.kind === 'creator' && !(await creatorOwnsProduct(supabase, caller.accountId, productId))) {
        return forbidden()
      }
      const { data, error } = await supabase
        .from('product_teachers')
        .select('id, product_id, teacher_name, created_at')
        .eq('product_id', productId)
        .order('created_at')
      if (error) return json({ error: error.message }, 500)
      return json({ teachers: data ?? [] })
    }

    if (action === 'list_creator_teachers') {
      if (caller.kind !== 'creator') return forbidden()
      const ids = await creatorProductIds(supabase, caller.accountId)
      if (!ids.length) return json({ teachers: [] })
      const { data, error } = await supabase
        .from('product_teachers')
        .select('*, product:products(title)')
        .in('product_id', ids)
        .order('created_at')
      if (error) return json({ error: error.message }, 500)
      return json({ teachers: data ?? [] })
    }

    if (action === 'add_teacher') {
      if (caller.kind !== 'creator') return forbidden()
      const productId = String(body.productId || '')
      const teacherName = String(body.teacherName || '').trim()
      if (!productId || !teacherName) return json({ error: 'Bad input' }, 400)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, productId))) return forbidden()
      const { data, error } = await supabase
        .from('product_teachers')
        .insert({ product_id: productId, teacher_name: teacherName })
        .select()
        .single()
      if (error) {
        if (error.code === '23505') return json({ error: 'Этот учитель уже добавлен к продукту' }, 400)
        return json({ error: error.message }, 500)
      }
      return json({ teacher: data })
    }

    if (action === 'remove_teacher') {
      if (caller.kind !== 'creator') return forbidden()
      const teacherId = String(body.teacherId || '')
      if (!teacherId) return json({ error: 'Missing teacherId' }, 400)
      const { data: row } = await supabase.from('product_teachers').select('product_id').eq('id', teacherId).maybeSingle()
      if (!row) return json({ error: 'Not found' }, 404)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, row.product_id))) return forbidden()
      const { error } = await supabase.from('product_teachers').delete().eq('id', teacherId)
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'product_buyer_count') {
      if (caller.kind !== 'creator') return forbidden()
      const productId = String(body.productId || '')
      if (!productId) return json({ error: 'Missing productId' }, 400)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, productId))) return forbidden()

      const optionIds = Array.isArray(body.recurringOptionIds)
        ? body.recurringOptionIds.filter((id: unknown): id is string => typeof id === 'string')
        : []
      const { data, error } = await supabase.rpc('product_price_audience', {
        p_product: productId, p_option_ids: optionIds,
      }).single()
      if (error) return json({ error: error.message }, 500)
      const { buyer_count: buyerCount, active_count: activeCount } = data as { buyer_count: number; active_count: number }
      return json({ count: body.activeRenewals === true ? activeCount : buyerCount, buyerCount })
    }

    if (action === 'list_purchases') {
      if (caller.kind !== 'creator') return forbidden()
      const ids = await creatorProductIds(supabase, caller.accountId, { includeArchived: true })
      if (!ids.length) return json({ purchases: [] })
      const { data: all, error } = await supabase
        .from('simple_purchases')
        .select('*')
        .in('product_id', ids)
        .order('created_at', { ascending: false })
      if (error) return json({ error: error.message }, 500)
      // Whoever left the waiting list or was removed from it is gone from the seller's lists
      // (their trial row would otherwise sit in "Неактивные"); a paid, open purchase stays.
      const { data: gone } = await supabase
        .from('product_applications')
        .select('product_id, buyer_profile_id')
        .in('product_id', ids)
        .in('status', ['removed', 'left'])
      const goneKeys = new Set(((gone ?? []) as { product_id: string; buyer_profile_id: string }[]).map((g) => `${g.product_id}:${g.buyer_profile_id}`))
      const data = ((all ?? []) as { id: string; product_id: string; simple_user_id?: string | null; buyer_profile_id?: string | null; is_trial?: boolean | null; status: string; [key: string]: unknown }[])
        .filter((p) => !(p.buyer_profile_id && goneKeys.has(`${p.product_id}:${p.buyer_profile_id}`) && (p.is_trial || p.status !== 'completed')))
      const simpleIds = [...new Set((data ?? []).map((p: { simple_user_id?: string | null }) => p.simple_user_id).filter(Boolean))] as string[]
      const profileIds = [...new Set((data ?? []).map((p: { buyer_profile_id?: string | null }) => p.buyer_profile_id).filter(Boolean))] as string[]
      const { data: users } = simpleIds.length
        ? await supabase.from('simple_users').select('id, name, phone').in('id', simpleIds)
        : { data: [] as { id: string; name: string; phone: string | null }[] }
      let profiles: { id: string; display_name: string | null; auth_user_id: string | null }[] = []
      if (profileIds.length) {
        const profileRes = await supabase.from('profiles').select('id, display_name, auth_user_id').in('id', profileIds)
        if (!profileRes.error) profiles = profileRes.data ?? []
      }
      const authIds = [...new Set(profiles.map((p) => p.auth_user_id).filter(Boolean))] as string[]
      const nicknameByAuth = new Map<string, string>()
      if (authIds.length) {
        const { data: nicks } = await supabase.from('nicknames').select('auth_user_id, nickname').in('auth_user_id', authIds)
        for (const n of nicks ?? []) nicknameByAuth.set(n.auth_user_id, n.nickname)
      }
      const userMap = new Map((users ?? []).map((u) => [u.id, u]))
      const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]))
      const submissions = await latestSubmissionsForPurchases(
        supabase,
        (data ?? []).map((p: { id: string }) => p.id),
      )
      const { data: paymentIssues } = await supabase.from('product_applications')
        .select('product_id, buyer_profile_id, status')
        .in('product_id', ids).eq('status', 'payment_issue')
      const paymentIssueKeys = new Set(((paymentIssues ?? []) as { product_id: string; buyer_profile_id: string }[])
        .map((row) => `${row.product_id}:${row.buyer_profile_id}`))
      // Every receipt of a purchase (renewals add more), newest first, for the buyer card.
      const receiptsByPurchase = new Map<string, unknown[]>()
      const purchaseIds = (data ?? []).map((p: { id: string }) => p.id)
      if (purchaseIds.length) {
        const { data: receipts } = await supabase
          .from('payment_submissions')
          .select('id, purchase_id, verification_status, detected_amount, detected_currency, receipt_mime_type, created_at')
          .in('purchase_id', purchaseIds)
          .order('created_at', { ascending: false })
        for (const r of (receipts ?? []) as { purchase_id: string }[]) {
          const list = receiptsByPurchase.get(r.purchase_id) ?? []
          list.push(r)
          receiptsByPurchase.set(r.purchase_id, list)
        }
      }
      const subscriptionByKey = new Map<string, unknown>()
      if (profileIds.length) {
        const { data: subs } = await supabase
          .from('subscriptions')
          .select('id, product_id, buyer_profile_id, billing_period, current_period_start, current_period_end, status')
          .in('product_id', ids)
          .in('buyer_profile_id', profileIds)
        for (const sub of (subs ?? []) as { product_id: string; buyer_profile_id: string }[]) {
          subscriptionByKey.set(`${sub.product_id}:${sub.buyer_profile_id}`, sub)
        }
      }
      return json({
        purchases: (data ?? []).map((p: {
          id: string
          simple_user_id?: string | null
          buyer_profile_id?: string | null
          buyer_first_name?: string | null
          buyer_last_name?: string | null
        }) => {
          const simple = p.simple_user_id ? userMap.get(p.simple_user_id) : null
          const profile = p.buyer_profile_id ? profileMap.get(p.buyer_profile_id) : null
          return {
            ...p,
            user: simple || (profile
              ? {
                id: profile.id,
                name: [p.buyer_first_name, p.buyer_last_name].filter(Boolean).join(' ') || profile.display_name || '',
                phone: '',
                nickname: (profile.auth_user_id && nicknameByAuth.get(profile.auth_user_id)) || null,
              }
              : null),
            latest_submission: submissions.get(p.id) || null,
            payment_issue: Boolean(p.buyer_profile_id && paymentIssueKeys.has(`${(p as { product_id?: string }).product_id}:${p.buyer_profile_id}`)),
            receipts: receiptsByPurchase.get(p.id) ?? [],
            subscription: p.buyer_profile_id
              ? subscriptionByKey.get(`${(p as { product_id?: string }).product_id}:${p.buyer_profile_id}`) ?? null
              : null,
          }
        }),
      })
    }

    if (action === 'report_payment_issue') {
      if (caller.kind !== 'creator') return forbidden()
      const purchaseId = String(body.purchaseId || '')
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 4000) : ''
      if (!purchaseId || !message) return json({ error: 'Bad input' }, 400)
      const { data: purchase } = await supabase.from('simple_purchases')
        .select('id, product_id, buyer_profile_id, status')
        .eq('id', purchaseId).maybeSingle()
      if (!purchase || !purchase.buyer_profile_id) return json({ error: 'Not found' }, 404)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, purchase.product_id))) return forbidden()
      if (purchase.status !== 'pending') return json({ error: 'Payment is already closed' }, 409)
      const { data: existingIssue } = await supabase.from('product_applications').select('status')
        .eq('product_id', purchase.product_id).eq('buyer_profile_id', purchase.buyer_profile_id).maybeSingle()
      if (existingIssue?.status === 'payment_issue') return json({ error: 'Payment issue was already reported' }, 409)
      const now = new Date().toISOString()
      const { data: updated, error: updateError } = await supabase.from('simple_purchases')
        .update({ payment_problem_at: now }).eq('id', purchaseId).eq('status', 'pending').select('id').maybeSingle()
      if (updateError) return json({ error: updateError.message }, 500)
      if (!updated) return json({ error: 'Payment is already closed' }, 409)
      const { error: applicationError } = await supabase.from('product_applications').upsert({
        product_id: purchase.product_id,
        buyer_profile_id: purchase.buyer_profile_id,
        status: 'payment_issue',
        applied_at: now,
        decided_at: now,
        pay_until: null,
      }, { onConflict: 'product_id,buyer_profile_id' })
      if (applicationError) {
        await supabase.from('simple_purchases').update({ payment_problem_at: null })
          .eq('id', purchaseId).eq('status', 'pending')
        if (applicationError.code === 'P0001') return json({ error: 'Payment is already closed' }, 409)
        return json({ error: applicationError.message }, 500)
      }
      const messageSent = await sendSellerMessage(supabase, caller.accountId, purchase.buyer_profile_id, message)
      if (!messageSent) {
        await supabase.from('product_applications').update({ status: 'pending', decided_at: null }).eq('product_id', purchase.product_id).eq('buyer_profile_id', purchase.buyer_profile_id).eq('status', 'payment_issue')
        await supabase.from('simple_purchases').update({ payment_problem_at: null }).eq('id', purchaseId).eq('status', 'pending')
        return json({ error: 'Could not send the message' }, 500)
      }
      return json({ ok: true })
    }

    if (action === 'update_purchase') {
      if (caller.kind !== 'creator') return forbidden()
      const purchaseId = String(body.purchaseId || '')
      const updates = body.updates && typeof body.updates === 'object' ? body.updates as Record<string, unknown> : null
      if (!purchaseId || !updates) return json({ error: 'Bad input' }, 400)
      const { data: purchase } = await supabase
        .from('simple_purchases')
        .select('id, product_id')
        .eq('id', purchaseId)
        .maybeSingle()
      if (!purchase) return json({ error: 'Not found' }, 404)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, purchase.product_id))) return forbidden()
      const allowed: Record<string, unknown> = {}
      if ('status' in updates) return json({ error: 'Use the payment confirmation action to change purchase status' }, 400)
      if ('assigned_teacher_id' in updates) allowed.assigned_teacher_id = updates.assigned_teacher_id
      if (typeof updates.can_choose_teacher === 'boolean') allowed.can_choose_teacher = updates.can_choose_teacher

      if (!Object.keys(allowed).length) return json({ ok: true })
      const { error } = await supabase.from('simple_purchases').update(allowed).eq('id', purchaseId)
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'set_purchase_access') {
      if (caller.kind !== 'creator') return forbidden()
      const purchaseId = String(body.purchaseId || '')
      const mode = String(body.mode || '')
      if (!purchaseId || !['forever', 'until', 'revoke'].includes(mode)) return json({ error: 'Bad input' }, 400)
      const until = mode === 'until' ? new Date(String(body.until || '')) : null
      if (until && Number.isNaN(until.getTime())) return json({ error: 'Bad date' }, 400)

      const { data: purchase } = await supabase
        .from('simple_purchases')
        .select('id, product_id, buyer_profile_id, status, is_trial')
        .eq('id', purchaseId)
        .maybeSingle()
      if (!purchase) return json({ error: 'Not found' }, 404)
      if (!(await creatorOwnsProduct(supabase, caller.accountId, purchase.product_id))) return forbidden()
      if (!['completed', 'revoked'].includes(purchase.status)) return json({ error: 'Purchase is not paid' }, 400)

      if (mode === 'revoke') {
        const { error } = await supabase.from('simple_purchases').update({ status: 'revoked' }).eq('id', purchaseId)
        if (error) return json({ error: error.message }, 500)
        if (purchase.buyer_profile_id) {
          await supabase
            .from('subscriptions')
            .update({ status: 'cancelled', current_period_end: new Date().toISOString() })
            .eq('product_id', purchase.product_id)
            .eq('buyer_profile_id', purchase.buyer_profile_id)
        }
        // The freed seat goes to the waiting list.
        await releaseSeats(supabase, purchase.product_id)
        return json({ ok: true })
      }

      // Opening access again also turns a trial into a normal purchase.
      const { error } = await supabase
        .from('simple_purchases')
        .update({
          status: 'completed',
          access_expires_at: until ? until.toISOString() : null,
          is_trial: false,
          trial_ends_at: null,
        })
        .eq('id', purchaseId)
      if (error) return json({ error: error.message }, 500)

      // Subscription products are gated by the subscription row; move its period to match.
      if (purchase.buyer_profile_id) {
        const { data: sub } = await supabase
          .from('subscriptions')
          .select('id')
          .eq('product_id', purchase.product_id)
          .eq('buyer_profile_id', purchase.buyer_profile_id)
          .maybeSingle()
        if (sub) {
          // "Forever" on a subscription: a period end far enough away that it never lapses.
          const periodEnd = until ? until.toISOString() : '2999-12-31T00:00:00.000Z'
          await supabase
            .from('subscriptions')
            .update({ status: 'active', current_period_end: periodEnd, renewal_reminder_sent_at: null })
            .eq('id', sub.id)
        }
      }
      return json({ ok: true })
    }

    if (action === 'list_subscriptions') {
      if (caller.kind !== 'creator') return forbidden()
      const ids = await creatorProductIds(supabase, caller.accountId, { includeArchived: true })
      if (!ids.length) return json({ subscriptions: [], counts: {} })

      const { data: subs, error } = await supabase
        .from('subscriptions')
        .select('*')
        .in('product_id', ids)
        .order('current_period_end', { ascending: true })
      if (error) return json({ error: error.message }, 500)

      const profileIds = [...new Set((subs ?? []).map((s: { buyer_profile_id: string }) => s.buyer_profile_id))]
      const productIds = [...new Set((subs ?? []).map((s: { product_id: string }) => s.product_id))]

      const { data: profiles } = profileIds.length
        ? await supabase.from('profiles').select('id, display_name').in('id', profileIds)
        : { data: [] as { id: string; display_name: string | null }[] }
      const { data: products } = productIds.length
        ? await supabase.from('products').select('id, title, billing_period').in('id', productIds)
        : { data: [] as { id: string; title: string; billing_period: string | null }[] }

      const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]))
      const productMap = new Map((products ?? []).map((p) => [p.id, p]))
      const counts: Record<string, number> = {}

      const rows = (subs ?? []).map((sub: SubscriptionRow) => {
        if (subscriptionGrantsAccess(sub)) {
          counts[sub.product_id] = (counts[sub.product_id] ?? 0) + 1
        }
        const profile = profileMap.get(sub.buyer_profile_id)
        const product = productMap.get(sub.product_id)
        return {
          ...sub,
          buyer_name: profile?.display_name || 'Buyer',
          product_title: product?.title || '',
        }
      })

      return json({ subscriptions: rows, counts })
    }

    if (action === 'list_users_by_ids') {
      const ids = Array.isArray(body.ids) ? body.ids.filter((x: unknown) => typeof x === 'string') : []
      if (!ids.length) return json({ users: [] })
      if (caller.kind !== 'creator') return forbidden()
      const productIds = await creatorProductIds(supabase, caller.accountId)
      const { data: schedules } = await supabase
        .from('schedules')
        .select('teacher_id')
        .in('product_id', productIds)
        .in('teacher_id', ids)
      const teacherIds = [...new Set((schedules ?? []).map((s: { teacher_id: string }) => s.teacher_id))]
      if (!teacherIds.length) return json({ users: [] })
      const { data } = await supabase.from('simple_users').select('id, name, phone').in('id', teacherIds)
      return json({ users: data ?? [] })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error('manage-products error', e)
    return json({ error: 'Internal error' }, 500)
  }
})
