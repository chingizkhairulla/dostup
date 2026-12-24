import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { accessPeriodFor, PERIOD_PRODUCT_COLUMNS, type PeriodProduct } from './accessPeriod.ts'

export type SubscriptionStatus = 'active' | 'past_due' | 'cancelled'
export type BillingPeriod = 'month' | 'quarter' | 'year' | '7d' | '14d' | 'custom'

const PERIOD_BY_INTERVAL: Record<string, BillingPeriod> = {
  '1m': 'month', '3m': 'quarter', '1y': 'year', '7d': '7d', '14d': '14d',
}

export type SubscriptionRow = {
  id: string
  product_id: string
  buyer_profile_id: string
  billing_period: BillingPeriod
  price: number
  next_price?: number | null
  current_period_start: string
  current_period_end: string
  status: SubscriptionStatus
  auto_renew: boolean
  payment_token_id: string | null
  renewal_reminder_sent_at: string | null
  created_at: string
}

export function addBillingPeriod(from: Date, period: BillingPeriod, days = 0): Date {
  const d = new Date(from)
  if (period === '7d' || period === '14d' || period === 'custom') {
    d.setDate(d.getDate() + days)
    return d
  }
  if (period === 'month') {
    d.setMonth(d.getMonth() + 1)
    return d
  }
  if (period === 'quarter') {
    d.setMonth(d.getMonth() + 3)
    return d
  }
  d.setFullYear(d.getFullYear() + 1)
  return d
}

export function subscriptionGrantsAccess(sub: Pick<SubscriptionRow, 'status' | 'current_period_end'>): boolean {
  const end = new Date(sub.current_period_end)
  if (end <= new Date()) return false
  if (sub.status === 'past_due') return false
  return sub.status === 'active' || sub.status === 'cancelled'
}

export async function productCategorySlug(
  supabase: SupabaseClient,
  productId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('products')
    .select('category_id, categories!inner(slug)')
    .eq('id', productId)
    .maybeSingle()
  const categories = data?.categories as { slug: string } | { slug: string }[] | null
  if (!categories) return null
  if (Array.isArray(categories)) return categories[0]?.slug ?? null
  return categories.slug ?? null
}

export async function isSubscriptionProduct(
  supabase: SupabaseClient,
  productId: string,
): Promise<boolean> {
  const slug = await productCategorySlug(supabase, productId)
  return slug === 'subscriptions'
}

export async function getSubscription(
  supabase: SupabaseClient,
  buyerProfileId: string,
  productId: string,
): Promise<SubscriptionRow | null> {
  const { data } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('buyer_profile_id', buyerProfileId)
    .eq('product_id', productId)
    .maybeSingle()
  return (data as SubscriptionRow | null) ?? null
}

export async function buyerHasActiveSubscription(
  supabase: SupabaseClient,
  buyerProfileId: string,
  productId: string,
): Promise<boolean> {
  const sub = await getSubscription(supabase, buyerProfileId, productId)
  if (!sub) return false
  return subscriptionGrantsAccess(sub)
}

export async function buyerHasProductAccess(
  supabase: SupabaseClient,
  buyerProfileId: string,
  productId: string,
): Promise<boolean> {
  const access = await buyerProductAccess(supabase, buyerProfileId, productId)
  return access.has(productId)
}

/**
 * The buyer may review a product they can open now or once paid for, even if that paid time
 * has run out (an overdue subscription or period product). Access the seller closed
 * (status 'revoked') does not count.
 */
export async function buyerCanReviewProduct(
  supabase: SupabaseClient,
  buyerProfileId: string,
  productId: string,
): Promise<boolean> {
  if (await buyerHasProductAccess(supabase, buyerProfileId, productId)) return true

  const { count: paid } = await supabase
    .from('simple_purchases')
    .select('id', { count: 'exact', head: true })
    .eq('buyer_profile_id', buyerProfileId)
    .eq('product_id', productId)
    .eq('status', 'completed')
  if ((paid ?? 0) > 0) return true

  const sub = await getSubscription(supabase, buyerProfileId, productId)
  return Boolean(sub)
}

// A lesson trial stays open until the seller confirms that the lesson took place.
export function trialOpen(row: { trial_ends_at?: string | null }, now = new Date()): boolean {
  return !row.trial_ends_at || new Date(row.trial_ends_at) > now
}

/** A seller-set end date closes a one-time purchase; NULL keeps it open for good. */
export function purchaseAccessOpen(row: { access_expires_at?: string | null }, now = new Date()): boolean {
  return !row.access_expires_at || new Date(row.access_expires_at) > now
}

export type BuyerProductAccess = 'full' | 'trial'

export async function buyerProductAccess(
  supabase: SupabaseClient,
  buyerProfileId: string,
  productId?: string,
): Promise<Map<string, BuyerProductAccess>> {
  const access = new Map<string, BuyerProductAccess>()
  const now = new Date()

  const purchasesQuery = supabase.from('simple_purchases')
    .select('product_id, is_trial, trial_ends_at, access_expires_at, pricing_payment_type')
    .eq('buyer_profile_id', buyerProfileId)
    .eq('status', 'completed')
  const subsQuery = supabase.from('subscriptions')
    .select('product_id, status, current_period_end')
    .eq('buyer_profile_id', buyerProfileId)
  const [{ data: purchases }, { data: subscriptions }] = await Promise.all([
    productId ? purchasesQuery.eq('product_id', productId) : purchasesQuery,
    productId ? subsQuery.eq('product_id', productId) : subsQuery,
  ])

  const openPurchases = new Set<string>()
  for (const row of purchases ?? []) {
    if (row.is_trial) {
      if (trialOpen(row, now)) access.set(row.product_id, 'trial')
    } else if (purchaseAccessOpen(row, now)) {
      // Paid once or free: open for good, even in «Подписки».
      if (row.pricing_payment_type === 'one_time') access.set(row.product_id, 'full')
      else openPurchases.add(row.product_id)
    }
  }
  await Promise.all([...openPurchases].map(async id => {
    if (!(await isSubscriptionProduct(supabase, id))) access.set(id, 'full')
  }))
  for (const sub of subscriptions ?? []) {
    if (subscriptionGrantsAccess(sub)) access.set(sub.product_id, 'full')
  }
  return access
}

export async function buyerAccessibleProductIds(supabase: SupabaseClient, buyerProfileId: string): Promise<string[]> {
  return [...(await buyerProductAccess(supabase, buyerProfileId)).keys()]
}

export async function activateOrExtendSubscription(
  supabase: SupabaseClient,
  input: {
    productId: string
    buyerProfileId: string
    price: number
    optionId?: string | null
    paymentType?: string | null
  },
): Promise<{ ok: true; subscription: SubscriptionRow } | { ok: false; error: string }> {
  const { data: product } = await supabase
    .from('products')
    .select(`id, price, billing_period, ${PERIOD_PRODUCT_COLUMNS}`)
    .eq('id', input.productId)
    .maybeSingle()

  // The period of the option that was paid for: a product can sell a month and a year side by side.
  const paid = product && accessPeriodFor(product as PeriodProduct, input.price, input.optionId, input.paymentType)
  const period = paid ? PERIOD_BY_INTERVAL[paid.interval] ?? 'custom' : product?.billing_period as BillingPeriod | null
  if (!product || !period) return { ok: false, error: 'Product payment period missing' }

  const price = Number(input.price) || Number(product.price) || 0
  const now = new Date()
  const existing = await getSubscription(supabase, input.buyerProfileId, input.productId)

  if (!existing) {
    const periodEnd = addBillingPeriod(now, period, paid?.days)
    const { data, error } = await supabase
      .from('subscriptions')
      .insert({
        product_id: input.productId,
        buyer_profile_id: input.buyerProfileId,
        billing_period: period,
        price,
        current_period_start: now.toISOString(),
        current_period_end: periodEnd.toISOString(),
        status: 'active',
        auto_renew: false,
        renewal_reminder_sent_at: null,
      })
      .select('*')
      .single()
    if (error) return { ok: false, error: error.message }
    return { ok: true, subscription: data as SubscriptionRow }
  }

  const base = new Date(existing.current_period_end)
  const extendFrom = base > now ? base : now
  const periodEnd = addBillingPeriod(extendFrom, period, paid?.days)

  const { data, error } = await supabase
    .from('subscriptions')
    .update({
      status: 'active',
      price,
      billing_period: period,
      current_period_start: extendFrom.toISOString(),
      current_period_end: periodEnd.toISOString(),
      renewal_reminder_sent_at: null,
    })
    .eq('id', existing.id)
    .select('*')
    .single()

  if (error) return { ok: false, error: error.message }
  return { ok: true, subscription: data as SubscriptionRow }
}

export async function onPurchaseCompleted(
  supabase: SupabaseClient,
  purchase: {
    product_id: string
    buyer_profile_id?: string | null
    simple_user_id?: string | null
    amount: number
    pricing_option_id?: string | null
    pricing_payment_type?: string | null
  },
): Promise<void> {
  const buyerProfileId = purchase.buyer_profile_id
  if (!buyerProfileId || purchase.pricing_payment_type === 'one_time') return
  if (!(await isSubscriptionProduct(supabase, purchase.product_id))) return

  const result = await activateOrExtendSubscription(supabase, {
    productId: purchase.product_id,
    buyerProfileId,
    price: purchase.amount,
    optionId: purchase.pricing_option_id,
    paymentType: purchase.pricing_payment_type,
  })
  if (!result.ok) {
    console.error('subscription activation failed', result.error)
  }
}

/**
 * A seller keeps one schedule for all their products, so the author's schedule (teacher_id
 * null) is open to anyone with access to any product of that seller. Teacher schedules stay
 * tied to their own product.
 */
export async function buyerScheduleScope(
  supabase: SupabaseClient,
  buyerProfileId: string,
): Promise<{ productIds: string[]; creatorAccountIds: string[] }> {
  const productIds = await buyerAccessibleProductIds(supabase, buyerProfileId)
  if (!productIds.length) return { productIds, creatorAccountIds: [] }
  const { data } = await supabase.from('products').select('creator_account_id').in('id', productIds)
  const creatorAccountIds = [
    ...new Set((data ?? []).map((p: { creator_account_id: string | null }) => p.creator_account_id).filter(Boolean)),
  ] as string[]
  return { productIds, creatorAccountIds }
}

/** Schedule ids from `scheduleIds` the buyer may see and book into. */
export async function buyerUsableScheduleIds(
  supabase: SupabaseClient,
  buyerProfileId: string,
  scheduleIds: string[],
): Promise<string[]> {
  if (!scheduleIds.length) return []
  const scope = await buyerScheduleScope(supabase, buyerProfileId)
  if (!scope.productIds.length) return []
  const { data } = await supabase
    .from('schedules')
    .select('id, product_id, teacher_id, product:products(creator_account_id)')
    .in('id', scheduleIds)
  const creators = new Set(scope.creatorAccountIds)
  type Row = {
    id: string
    product_id: string
    teacher_id: string | null
    product: { creator_account_id: string | null } | { creator_account_id: string | null }[] | null
  }
  const creatorOf = (row: Row) => {
    const product = Array.isArray(row.product) ? row.product[0] : row.product
    return product?.creator_account_id ?? null
  }
  return ((data ?? []) as unknown as Row[])
    .filter((s) => {
      if (scope.productIds.includes(s.product_id)) return true
      const creator = creatorOf(s)
      return !s.teacher_id && !!creator && creators.has(creator)
    })
    .map((s) => s.id)
}
