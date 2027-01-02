import { json, optionsResponse } from '../_shared/http.ts'
import {
  CHECKOUT_COLUMNS,
  resolveUser,
  serviceClient,
  unauthorized,
} from '../_shared/session.ts'
import { latestSubmissionForPurchase } from '../_shared/purchase.ts'
import { fillLinkedPaymentDetails } from '../_shared/linkedPaymentDetails.ts'
import { accessPeriodFor, PERIOD_PRODUCT_COLUMNS, purchasePeriod, type PeriodProduct } from '../_shared/accessPeriod.ts'
import {
  afterPaidPurchase,
  buyerProductState,
  notify,
  paymentDecision,
  sendSellerMessage,
  shutOut,
  TRIAL_OPEN_MESSAGE,
  TRIAL_PRODUCT_COLUMNS,
  trialDecision,
} from '../_shared/trial.ts'
import {
  getSubscription,
  onPurchaseCompleted,
  purchaseAccessOpen,
  subscriptionGrantsAccess,
  trialOpen,
  type SubscriptionRow,
} from '../_shared/subscription.ts'
import { escapeIlike } from '../_shared/profiles.ts'
import { namesFromBody, saveBuyerName } from '../_shared/buyerName.ts'
import { serve } from '../_shared/serve.ts'
import { toLanguage } from '../_shared/pushText.ts'

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const body = await req.json().catch(() => ({}))
    const action = typeof body.action === 'string' ? body.action : 'get_product'
    const supabase = serviceClient()

    if (action === 'get_product') {
      const idOrSlug = String(body.idOrSlug || body.productId || '').trim()
      if (!idOrSlug) return json({ error: 'Missing product' }, 400)

      let { data } = await supabase
        .from('products')
        .select(CHECKOUT_COLUMNS)
        .eq('slug', idOrSlug)
        .eq('is_active', true)
        .maybeSingle()

      if (!data) {
        const result = await supabase
          .from('products')
          .select(CHECKOUT_COLUMNS)
          .eq('id', idOrSlug)
          .eq('is_active', true)
          .maybeSingle()
        data = result.data
      }

      if (data?.is_paused) {
        const { kaspi_link: _l, kaspi_phone: _p, pricing_options, ...rest } = data as Record<string, unknown>
        const strippedOptions = Array.isArray(pricing_options)
          ? pricing_options.map((opt) => {
              const { kaspi_link: _ol, kaspi_phone: _op, kaspi_card: _oc, bank: _b, bank_name: _bn, ...optRest } =
                (opt ?? {}) as Record<string, unknown>
              return optRest
            })
          : pricing_options
        return json({ product: { ...rest, kaspi_link: null, kaspi_phone: null, pricing_options: strippedOptions } })
      }

      if (!data) return json({ product: null })
      const [product] = await fillLinkedPaymentDetails(supabase, [data])
      return json({ product })
    }

    if (action === 'lookup_teacher') {
      const productId = String(body.productId || '').trim()
      const teacherName = String(body.teacherName || '').trim()
      if (!productId || !teacherName) return json({ teacherId: null })

      const { data: assigned } = await supabase
        .from('product_teachers')
        .select('teacher_name')
        .eq('product_id', productId)
        .ilike('teacher_name', escapeIlike(teacherName))
        .maybeSingle()
      if (!assigned) return json({ teacherId: null })

      const { data: user } = await supabase
        .from('simple_users')
        .select('id')
        .ilike('name', escapeIlike(teacherName))
        .eq('role', 'teacher')
        .maybeSingle()
      return json({ teacherId: user?.id ?? null })
    }

    const user = await resolveUser(supabase, String(body.sessionToken || ''))
    if (!user) return unauthorized()

    if (action === 'set_role') {
      const role = body.role === 'creator' ? 'creator' : 'student'
      const { error } = await supabase.from('simple_users').update({ role }).eq('id', user.userId)
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true, role })
    }

    if (action === 'list_my_purchases') {
      const status = body.status || 'completed'
      const { data, error } = await supabase
        .from('simple_purchases')
        .select('id, product_id, status, amount, created_at, confirmed_at, can_choose_teacher, assigned_teacher_id, access_expires_at, is_trial, trial_ends_at, pricing_option_id, pricing_payment_type, pricing_interval, pricing_days')
        .eq('buyer_profile_id', user.userId)
        .eq('status', status)
      if (error) return json({ error: error.message }, 500)
      const { data: pendingRows } = body.includePending === true
        ? await supabase.from('simple_purchases')
          .select('id, product_id, status, amount, created_at, confirmed_at, can_choose_teacher, assigned_teacher_id, access_expires_at, is_trial, trial_ends_at, pricing_option_id, pricing_payment_type, payment_problem_at')
          .eq('buyer_profile_id', user.userId).eq('status', 'pending')
        : { data: [] as Record<string, unknown>[] }
      type Row = {
        id: string
        product_id: string
        status?: string
        amount: number
        created_at: string
        payment_problem_at?: string | null
        has_receipt?: boolean
        payment_issue?: boolean
        access_expires_at?: string | null
        is_trial?: boolean | null
        trial_ends_at?: string | null
        pricing_option_id?: string | null
        pricing_payment_type?: string | null
        pricing_interval?: string | null
        pricing_days?: number | null
      }
      // Removed from the waiting list or left it: the product is gone from "Покупки" (a paid,
      // open purchase stays).
      const { data: gone } = await supabase
        .from('product_applications')
        .select('product_id')
        .eq('buyer_profile_id', user.userId)
        .in('status', ['removed', 'left'])
      const goneProducts = new Set(((gone ?? []) as { product_id: string }[]).map((g) => g.product_id))
      const all = ((data ?? []) as Row[]).filter(
        (p) => !(goneProducts.has(p.product_id) && (p.is_trial || (p as { status?: string }).status !== 'completed')),
      )
      if (!all.length && !pendingRows?.length) return json({ purchases: [] })

      const productIds = [...new Set([...all.map((p) => p.product_id), ...((pendingRows ?? []) as unknown as Row[]).map((p) => p.product_id)])]
      const { data: products } = await supabase
        .from('products')
        .select(`id, title, headline, telegram_link, group_link_label, category_id, archived_at, ${PERIOD_PRODUCT_COLUMNS}`)
        .in('id', productIds)
      const { data: subCategory } = await supabase
        .from('categories')
        .select('id')
        .eq('slug', 'subscriptions')
        .maybeSingle()
      type ProductRow = PeriodProduct & {
        id: string
        title: string
        headline: string | null
        telegram_link: string | null
        group_link_label: string | null
        category_id: string | null
        archived_at: string | null
      }
      const productById = new Map(((products ?? []) as ProductRow[]).map((p) => [p.id, p]))
      const periodOf = (row: Row) => {
        const product = productById.get(row.product_id)
        if (!product || row.is_trial || product.category_id === subCategory?.id) return null
        return purchasePeriod(product, row)
      }

      // Access the seller ended, or a trial that is over, is no longer "mine" on the buyer's side.
      const open = status === 'completed'
        ? all.filter((p) => !productById.get(p.product_id)?.archived_at && (p.is_trial ? trialOpen(p) : purchaseAccessOpen(p)))
        : all
      const rows: Array<Row & { has_access: boolean }> = open.map((p) => ({ ...p, has_access: true }))

      const requestRows = (pendingRows ?? []) as unknown as Row[]
      const requestIds = requestRows.map((p) => (p as Row & { id?: string }).id).filter(Boolean) as string[]
      const { data: requestReceipts } = requestIds.length
        ? await supabase.from('payment_submissions').select('purchase_id').in('purchase_id', requestIds)
        : { data: [] as { purchase_id: string }[] }
      const hasReceipt = new Set((requestReceipts ?? []).map((r) => r.purchase_id))
      const { data: issueApps } = await supabase.from('product_applications').select('product_id')
        .eq('buyer_profile_id', user.userId).eq('status', 'payment_issue').in('product_id', productIds)
      const issueProducts = new Set((issueApps ?? []).map((a) => a.product_id))
      for (const p of requestRows) {
        const id = (p as Row & { id?: string }).id
        rows.push({ ...p, has_access: false, has_receipt: Boolean(id && hasReceipt.has(id)), payment_issue: issueProducts.has(p.product_id) } as Row & { has_access: boolean })
      }

      // The purchases table keeps expired periods and trials so the buyer can renew or apply.
      if (status === 'completed' && body.includeRenewable === true) {
        const openProducts = new Set(open.map((p) => p.product_id))
        const latestExpired = new Map<string, Row>()
        for (const p of all) {
          if (openProducts.has(p.product_id) || productById.get(p.product_id)?.archived_at || (!p.is_trial && !periodOf(p))) continue
          const prev = latestExpired.get(p.product_id)
          if (!prev || new Date(p.created_at) > new Date(prev.created_at)) latestExpired.set(p.product_id, p)
        }
        for (const p of latestExpired.values()) rows.push({ ...p, has_access: false })
      }

      // A trial lesson has no length in days; a trial period does.
      const trialProductIds = [...new Set(rows.filter((p) => p.is_trial).map((p) => p.product_id))]
      const lessonTrials = new Set<string>()
      if (trialProductIds.length) {
        const { data: trials } = await supabase
          .from('product_trials')
          .select('product_id, trial_days')
          .eq('buyer_profile_id', user.userId)
          .in('product_id', trialProductIds)
        for (const t of trials ?? []) if (t.trial_days == null) lessonTrials.add(t.product_id)
      }

      return json({
        purchases: rows.map((purchase) => {
          const product = productById.get(purchase.product_id)
          const period = status === 'completed' ? periodOf(purchase) : null
          return {
            ...purchase,
            status: purchase.status ?? status,
            trial_lesson: Boolean(purchase.is_trial && lessonTrials.has(purchase.product_id)),
            period_days: period?.days ?? null,
            period_interval: period?.interval ?? null,
            product: product
              ? {
                  id: product.id,
                  title: product.title,
                  headline: product.headline,
                  // The group link goes out only after a purchase; a trial does not get it.
                  telegram_link: purchase.is_trial || product.archived_at ? null : product.telegram_link,
                  group_link_label: product.group_link_label,
                }
              : null,
          }
        }),
      })
    }

    if (action === 'get_my_purchase') {
      const productId = String(body.productId || '').trim()
      if (!productId) return json({ error: 'Missing productId' }, 400)
      const purchaseId = typeof body.purchaseId === 'string' ? body.purchaseId : null
      const product = await supabase.from('products')
        .select(PERIOD_PRODUCT_COLUMNS).eq('id', productId).maybeSingle()
      if (product.error) throw product.error

      const { data: rows, error } = await supabase.from('simple_purchases')
        .select('*').eq('product_id', productId)
        .or(`buyer_profile_id.eq.${user.userId},simple_user_id.eq.${user.userId}`)
        .order('created_at', { ascending: false })
      if (error) throw error
      const purchase = purchaseId
        ? rows?.find(row => row.id === purchaseId)
        : rows?.find(row => row.status === 'pending')
      const completed = rows?.find(row => row.status === 'completed' && !row.is_trial)
      const subscription = await getSubscription(supabase, user.userId, productId)
      const recurring = body.renew === true && completed && product.data
        && purchasePeriod(product.data as PeriodProduct, completed)
      const renewal = subscription ? {
        price: subscription.next_price ?? subscription.price,
        optionId: completed?.pricing_option_id ?? null,
      } : recurring && completed && Number(completed.amount) > 0 ? {
        price: completed.renewal_price ?? completed.amount,
        optionId: completed.pricing_option_id,
      } : null

      // Existing completed payments are not an open checkout request. Returning one here made
      // the checkout page redirect buyers away before they could intentionally buy again.
      const current = purchase
      if (!current) return json({ purchase: null, renewal })
      const submission = await latestSubmissionForPurchase(supabase, current.id)
      return json({ purchase: { ...current, latest_submission: submission }, renewal })
    }

    if (action === 'list_price_notifications') {
      const { data, error } = await supabase.from('subscription_price_notifications')
        .select('id, product_id, product_title, price, created_at')
        .eq('buyer_profile_id', user.userId)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return json({ notifications: data ?? [] })
    }

    if (action === 'list_my_subscriptions') {
      const { data, error } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('buyer_profile_id', user.userId)
        .order('current_period_end', { ascending: true })
      if (error) return json({ error: error.message }, 500)
      if (!data?.length) return json({ subscriptions: [] })
      const productIds = data.map((s: { product_id: string }) => s.product_id)
      const { data: products } = await supabase
        .from('products')
        .select('id, title, headline, telegram_link, group_link_label, slug, billing_period, price')
        .in('id', productIds)
      return json({
        subscriptions: (data as SubscriptionRow[]).map((sub) => ({
          ...sub,
          has_access: subscriptionGrantsAccess(sub),
          product: products?.find((p: { id: string }) => p.id === sub.product_id) || null,
        })),
      })
    }

    if (action === 'cancel_subscription') {
      const subscriptionId = String(body.subscriptionId || '').trim()
      if (!subscriptionId) return json({ error: 'Missing subscriptionId' }, 400)
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('id, buyer_profile_id, status')
        .eq('id', subscriptionId)
        .maybeSingle()
      if (!sub || sub.buyer_profile_id !== user.userId) return json({ error: 'Not found' }, 404)
      if (sub.status === 'cancelled') return json({ ok: true })
      const { error } = await supabase
        .from('subscriptions')
        .update({ status: 'cancelled' })
        .eq('id', subscriptionId)
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'create_purchase') {
      const productId = String(body.productId || '').trim()
      if (!productId) return json({ error: 'Missing productId' }, 400)

      const { data: product } = await supabase
        .from('products')
        .select(`price, is_active, is_paused, billing_period, ${TRIAL_PRODUCT_COLUMNS}, ${PERIOD_PRODUCT_COLUMNS}`)
        .eq('id', productId)
        .maybeSingle()
      if (!product || !product.is_active || product.is_paused) {
        return json({ error: 'Product unavailable' }, 400)
      }
      // The same rules as the storefront button, checked here so a direct call cannot skip them:
      // ended sales, no seats, "only with permission" without the seller's permission, etc.
      const state = await buyerProductState(supabase, product, user.userId)
      const decision = paymentDecision(state)
      if (!decision.ok) return json({ error: decision.error, code: decision.code }, 409)

      // The first and last name are required for every purchase; "I paid" saves them to the profile.
      const names = namesFromBody(body)
      if (!names.firstName || !names.lastName) {
        return json({ error: 'Укажите имя и фамилию', code: 'name_required' }, 400)
      }
      const { data: existing, error: existingError } = await supabase.from('simple_purchases')
        .select('id, status, amount, renewal_price, pricing_option_id, pricing_payment_type, pricing_interval, pricing_days, is_trial, buyer_first_name, buyer_last_name')
        .eq('product_id', productId).eq('buyer_profile_id', user.userId)
        .in('status', ['pending', 'completed'])
        .order('created_at', { ascending: false })
      if (existingError) throw existingError
      const pending = existing?.find(row => row.status === 'pending')
      if (pending) return json({ purchase: pending })

      const paid = existing?.find(row => row.status === 'completed' && !row.is_trial)
      const savedName = await saveBuyerName(supabase, user.userId, names.firstName, names.lastName)
      if ('error' in savedName) return json({ error: savedName.error }, 500)
      const subscription = await getSubscription(supabase, user.userId, productId)
      const recurring = paid?.pricing_payment_type
        ? paid.pricing_payment_type === 'recurring'
        : product.payment_type === 'recurring' || Boolean(product.billing_period)
      // Free lifetime access is grandfathered when the seller starts charging.
      const renewingPeriod = body.renew === true && paid && Number(paid.amount) > 0
        && purchasePeriod(product as PeriodProduct, paid)
      const options = Array.isArray(product.pricing_options) ? product.pricing_options : []
      const option = options.find(opt => opt.id === (paid?.pricing_option_id ?? body.optionId)) ?? options[0]
      const price = subscription ? subscription.next_price ?? subscription.price
        : paid ? paid.renewal_price ?? paid.amount
        : option?.price ?? product.price
      const optionId = paid?.pricing_option_id ?? option?.id ?? null
      const paymentType = paid?.pricing_payment_type ?? option?.payment_type ?? (recurring ? 'recurring' : 'one_time')
      const currentPeriod = accessPeriodFor(product as PeriodProduct, price, optionId, paymentType)
      const priceChanged = (subscription ? subscription.next_price : paid?.renewal_price) != null
      const paidPeriod = paid ? purchasePeriod(product as PeriodProduct, paid) : null
      const period = priceChanged ? currentPeriod ?? paidPeriod : paidPeriod ?? currentPeriod
      const insertData: Record<string, unknown> = {
        buyer_profile_id: user.userId,
        buyer_first_name: names.firstName,
        buyer_last_name: names.lastName,
        product_id: productId,
        amount: Number(price),
        pricing_option_id: optionId,
        pricing_payment_type: paymentType,
        pricing_interval: period?.interval ?? null,
        pricing_days: period?.days ?? null,
        status: Number(price) === 0 ? 'completed' : 'pending',
        ...(Number(price) === 0 ? { confirmed_at: new Date().toISOString() } : {}),
      }
      if (typeof body.assignedTeacherId === 'string' && body.assignedTeacherId) {
        insertData.assigned_teacher_id = body.assignedTeacherId
      }
      if (body.canChooseTeacher === true) insertData.can_choose_teacher = true

      const { data, error } = await supabase
        .from('simple_purchases')
        .insert(insertData)
        .select()
        .single()
      if (error) return json({ error: error.message }, 500)
      if (data.status === 'completed') {
        await onPurchaseCompleted(supabase, data)
        await afterPaidPurchase(supabase, data)
      }
      return json({ purchase: data })
    }

    if (action === 'cancel_pending') {
      const purchaseId = String(body.purchaseId || '').trim()
      if (!purchaseId) return json({ error: 'Missing purchaseId' }, 400)
      // Pressing "I paid" creates a durable request. Only the seller can close it.
      const { data: purchase } = await supabase.from('simple_purchases')
        .select('id, buyer_profile_id, status').eq('id', purchaseId).maybeSingle()
      if (!purchase || purchase.buyer_profile_id !== user.userId) return json({ error: 'Not found' }, 404)
      return json({ ok: true, kept: purchase.status === 'pending' || purchase.status === 'completed' })
    }

    if (action === 'remove_payment_receipt') {
      const purchaseId = String(body.purchaseId || '').trim()
      const submissionId = String(body.submissionId || '').trim()
      if (!purchaseId || !submissionId) return json({ error: 'Bad input' }, 400)
      const { data: purchase } = await supabase.from('simple_purchases')
        .select('id, buyer_profile_id, status').eq('id', purchaseId).maybeSingle()
      if (!purchase || purchase.buyer_profile_id !== user.userId) return json({ error: 'Not found' }, 404)
      if (purchase.status !== 'pending') return json({ error: 'Payment is already closed' }, 409)
      const { data: submission } = await supabase.from('payment_submissions')
        .select('id, receipt_path').eq('id', submissionId).eq('purchase_id', purchaseId).maybeSingle()
      if (!submission) return json({ error: 'Receipt not found' }, 404)
      const { error } = await supabase.from('payment_submissions').delete().eq('id', submission.id)
      if (error?.code === 'P0001') return json({ error: 'Payment is already closed' }, 409)
      if (error) return json({ error: error.message }, 500)
      const { error: storageError } = await supabase.storage.from('payment-receipts').remove([submission.receipt_path])
      if (storageError) console.error('receipt file removal failed', storageError)
      return json({ ok: true })
    }

    // Everything the storefront button needs for this buyer: trial, application, seats, payment.
    if (action === 'storefront_state' || action === 'seat_status' || action === 'check_trial') {
      const productId = String(body.productId || '').trim()
      if (!productId) return json({ error: 'Missing productId' }, 400)
      const { data: product } = await supabase.from('products').select(`is_active, is_paused, ${TRIAL_PRODUCT_COLUMNS}`).eq('id', productId).maybeSingle()
      if (!product) return json({ error: 'Not found' }, 404)
      const state = await buyerProductState(supabase, product, user.userId)
      if (!product.is_active || product.is_paused) state.salesClosed = true
      const pay = paymentDecision(state)
      const trial = trialDecision(state)
      const { data: pendingPurchase } = await supabase.from('simple_purchases')
        .select('id, payment_problem_at').eq('product_id', productId)
        .eq('buyer_profile_id', user.userId).eq('status', 'pending')
        .order('created_at', { ascending: false }).limit(1).maybeSingle()
      let paymentRequest: { id: string; hasReceipt: boolean; paymentProblem: boolean } | null = null
      if (pendingPurchase) {
        const { data: latest } = await supabase.from('payment_submissions').select('id')
          .eq('purchase_id', pendingPurchase.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
        paymentRequest = { id: pendingPurchase.id, hasReceipt: Boolean(latest), paymentProblem: state.application?.status === 'payment_issue' }
      }
      return json({
        ...state,
        canBuy: pay.ok,
        payCode: pay.ok ? null : pay.code,
        canStartTrial: trial.ok,
        paymentRequest,
        // Older clients read these.
        hasFreeTrial: Boolean(state.trialMode),
        hasUsedTrial: state.trial !== 'none',
        canUseTrial: trial.ok,
        trialDays: product.trial_days ?? null,
      })
    }

    // "Подать заявку": after the trial lesson ("lesson" kind) the request waits for the seller in
    // Platform notifications for this buyer ("Пробный доступ окончен", "Вам открыли оплату…").
    if (action === 'list_notifications') {
      const { data, error } = await supabase
        .from('app_notifications')
        .select('id, product_id, kind, title, body, params, created_at')
        .eq('buyer_profile_id', user.userId)
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) return json({ error: error.message }, 500)
      return json({ notifications: data ?? [] })
    }

    // "Ожидающие"; when the seats ran out during a "period" trial it joins the waiting list.
    if (action === 'apply') {
      const productId = String(body.productId || '').trim()
      if (!productId || body.wantToPay !== true) return json({ error: 'Bad input' }, 400)
      const { data: product } = await supabase.from('products').select(TRIAL_PRODUCT_COLUMNS).eq('id', productId).maybeSingle()
      if (!product) return json({ error: 'Not found' }, 404)
      const state = await buyerProductState(supabase, product, user.userId)
      if (state.salesClosed || shutOut(state)) return json({ error: 'Мест нет', code: 'no_seats' }, 409)
      if (state.application) return json({ ok: true, status: state.application.status })
      if (state.trial === 'none') return json({ error: 'Сначала получите пробный доступ', code: 'trial_first' }, 409)
      let status: 'pending' | 'closed'
      if (state.trialMode === 'lesson') {
        if (!state.lessonHeld) return json({ error: 'Доступно после пробного урока', code: 'lesson_not_held' }, 409)
        status = 'pending'
      } else {
        if (paymentDecision(state).ok) return json({ error: 'Оплата уже доступна', code: 'can_pay' }, 409)
        status = 'closed'
      }
      const { error } = await supabase.from('product_applications').insert({
        product_id: productId,
        buyer_profile_id: user.userId,
        status,
        applied_at: new Date().toISOString(),
      })
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true, status })
    }

    // "Выйти" from the waiting list: gone from the seller's lists for good, no new trial or purchase.
    if (action === 'leave_waitlist') {
      const productId = String(body.productId || '').trim()
      if (!productId) return json({ error: 'Missing productId' }, 400)
      const { data: application } = await supabase
        .from('product_applications')
        .select('id, status')
        .eq('product_id', productId)
        .eq('buyer_profile_id', user.userId)
        .maybeSingle()
      if (!application || !['allowed', 'closed', 'pending'].includes(application.status)) {
        return json({ error: 'Not in the waiting list' }, 409)
      }
      const leftAt = new Date().toISOString()
      await supabase
        .from('product_applications')
        .update({ status: 'left', decided_at: leftAt, pay_until: null })
        .eq('id', application.id)
      // As with removal by the seller: a trial still on ends with it.
      await supabase
        .from('simple_purchases')
        .update({ trial_ends_at: leftAt, trial_end_notified_at: leftAt })
        .eq('product_id', productId)
        .eq('buyer_profile_id', user.userId)
        .eq('is_trial', true)
        .or(`trial_ends_at.is.null,trial_ends_at.gt."${leftAt}"`)
      const { data: product } = await supabase.from('products').select('id, title, creator_account_id').eq('id', productId).maybeSingle()
      const { data: me } = await supabase.from('profiles').select('display_name').eq('id', user.userId).maybeSingle()
      if (product?.creator_account_id) {
        await notify(supabase, { creatorAccountId: product.creator_account_id }, {
          productId,
          kind: 'waitlist_left',
          title: `${me?.display_name || 'Покупатель'} вышел из листа ожидания`,
          body: product.title ?? '',
          params: { name: me?.display_name || 'Покупатель', product: product.title ?? '' },
        })
      }
      return json({ ok: true })
    }

    if (action === 'activate_trial') {
      const productId = String(body.productId || '').trim()
      if (!productId) return json({ error: 'Missing productId' }, 400)

      const { data: product } = await supabase
        .from('products')
        .select(`is_active, is_paused, ${TRIAL_PRODUCT_COLUMNS}`)
        .eq('id', productId)
        .maybeSingle()
      if (!product || !product.is_active || product.is_paused) {
        return json({ error: 'Product unavailable' }, 400)
      }
      const { data: profile } = await supabase.from('profiles').select('type').eq('id', user.userId).maybeSingle()
      if (profile?.type !== 'buyer') return json({ error: 'Переключитесь на профиль покупателя', code: 'not_buyer' }, 403)

      const state = await buyerProductState(supabase, product, user.userId)
      const decision = trialDecision(state)
      if (!decision.ok) return json({ error: decision.error, code: decision.code, message: decision.error }, 409)

      // The first and last name from the trial window go to the buyer profile, as with a purchase.
      const names = namesFromBody(body)
      if (!names.firstName || !names.lastName) {
        return json({ error: 'Укажите имя и фамилию', code: 'name_required' }, 400)
      }
      const savedName = await saveBuyerName(supabase, user.userId, names.firstName, names.lastName)
      if ('error' in savedName) return json({ error: savedName.error }, 500)

      const mode = state.trialMode!
      const now = new Date()
      const days = mode === 'period' ? Math.max(1, Number(product.trial_days) || 7) : null
      // "Lesson" has no end date: it closes when the seller confirms the trial lesson took place.
      const endsAt = days ? new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString() : null

      const { error: trialError } = await supabase.from('product_trials').insert({
        product_id: productId,
        buyer_profile_id: user.userId,
        trial_days: days,
        starts_at: now.toISOString(),
        ends_at: endsAt,
      })
      if (trialError) {
        return json({ error: 'trial_already_used', message: 'Пробный доступ уже был использован' }, 409)
      }

      const { error: purchaseError } = await supabase.from('simple_purchases').insert({
        buyer_profile_id: user.userId,
        product_id: productId,
        amount: 0,
        status: 'completed',
        is_trial: true,
        trial_ends_at: endsAt,
        confirmed_at: now.toISOString(),
      })
      if (purchaseError) {
        await supabase.from('product_trials').delete().eq('product_id', productId).eq('buyer_profile_id', user.userId)
        return json({ error: purchaseError.message }, 500)
      }

      if (product.creator_account_id) {
        await sendSellerMessage(
          supabase,
          product.creator_account_id,
          user.userId,
          TRIAL_OPEN_MESSAGE[toLanguage(body.lang)],
        )
      }
      return json({ ok: true, trialMode: mode, trialEndsAt: endsAt, trialDays: days })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error('checkout error', e)
    return json({ error: 'Internal error' }, 500)
  }
})
