import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { accessPeriodFor, type PeriodProduct } from '../_shared/accessPeriod.ts'
import type { LocalizedPush } from '../_shared/pushText.ts'
import {
  isSubscriptionProduct,
  purchaseAccessOpen,
  type SubscriptionStatus,
  trialOpen,
} from '../_shared/subscription.ts'
import { notify } from '../_shared/trial.ts'

export type BuyerDeletePurchaseAccess = 'trial' | 'free' | 'paid_until' | 'until' | 'forever'

export type BuyerDeletePurchase = {
  id: string
  title: string
  access: BuyerDeletePurchaseAccess
  date: string | null
}

type PurchaseRow = {
  id: string
  product_id: string
  amount: number | string | null
  is_trial: boolean | null
  trial_ends_at: string | null
  access_expires_at: string | null
  pricing_option_id: string | null
  pricing_payment_type: string | null
  created_at: string
}

type SubscriptionRow = {
  id: string
  product_id: string
  status: SubscriptionStatus
  current_period_end: string
  price: number | string | null
}

type ProductRow = PeriodProduct & {
  id: string
  title: string | null
  billing_period: string | null
}

function subscriptionActiveAt(sub: Pick<SubscriptionRow, 'status' | 'current_period_end'>, now: Date): boolean {
  const end = new Date(sub.current_period_end)
  if (end <= now) return false
  if (sub.status === 'past_due') return false
  return sub.status === 'active' || sub.status === 'cancelled'
}

function createdAtMs(row: { created_at: string }): number {
  const parsed = Date.parse(row.created_at)
  return Number.isNaN(parsed) ? 0 : parsed
}

function pickBestPurchase(rows: PurchaseRow[]): PurchaseRow {
  return [...rows].sort((a, b) => {
    const aForever = !a.access_expires_at
    const bForever = !b.access_expires_at
    if (aForever !== bForever) return aForever ? -1 : 1
    if (a.access_expires_at && b.access_expires_at) {
      const diff = Date.parse(b.access_expires_at) - Date.parse(a.access_expires_at)
      if (diff !== 0) return diff
    }
    return createdAtMs(b) - createdAtMs(a)
  })[0]
}

export async function isTeacherProfile(supabase: SupabaseClient, profileId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('product_teachers')
    .select('id')
    .eq('profile_id', profileId)
    .limit(1)
  if (error) throw error
  return (data?.length ?? 0) > 0
}

export async function buyerDeleteStatus(
  supabase: SupabaseClient,
  buyerProfileId: string,
  now = new Date(),
): Promise<{ purchases: BuyerDeletePurchase[] }> {
  const [purchasesRes, subsRes] = await Promise.all([
    supabase
      .from('simple_purchases')
      .select('id, product_id, amount, is_trial, trial_ends_at, access_expires_at, pricing_option_id, pricing_payment_type, created_at')
      .eq('buyer_profile_id', buyerProfileId)
      .eq('status', 'completed'),
    supabase
      .from('subscriptions')
      .select('id, product_id, status, current_period_end, price')
      .eq('buyer_profile_id', buyerProfileId),
  ])

  if (purchasesRes.error) throw purchasesRes.error
  if (subsRes.error) throw subsRes.error

  const purchaseRows = (purchasesRes.data ?? []) as PurchaseRow[]
  const subRows = (subsRes.data ?? []) as SubscriptionRow[]

  const activeSubs = new Map<string, SubscriptionRow>()
  for (const sub of subRows) {
    if (subscriptionActiveAt(sub, now)) {
      const prev = activeSubs.get(sub.product_id)
      if (!prev || Date.parse(sub.current_period_end) > Date.parse(prev.current_period_end)) {
        activeSubs.set(sub.product_id, sub)
      }
    }
  }

  const openTrials = new Map<string, PurchaseRow>()
  const openNonTrials = new Map<string, PurchaseRow[]>()
  const latestNonTrialByProduct = new Map<string, PurchaseRow>()

  for (const row of purchaseRows) {
    if (row.is_trial) {
      if (trialOpen(row, now)) {
        const prev = openTrials.get(row.product_id)
        if (!prev || createdAtMs(row) >= createdAtMs(prev)) {
          openTrials.set(row.product_id, row)
        }
      }
      continue
    }

    const prevLatest = latestNonTrialByProduct.get(row.product_id)
    if (!prevLatest || createdAtMs(row) >= createdAtMs(prevLatest)) {
      latestNonTrialByProduct.set(row.product_id, row)
    }

    if (purchaseAccessOpen(row, now)) {
      const list = openNonTrials.get(row.product_id) ?? []
      list.push(row)
      openNonTrials.set(row.product_id, list)
    }
  }

  const nonSubPaidProducts = new Set<string>()
  const candidates = [...openNonTrials.keys()].filter((id) => !activeSubs.has(id))
  await Promise.all(
    candidates.map(async (productId) => {
      if (!(await isSubscriptionProduct(supabase, productId))) {
        nonSubPaidProducts.add(productId)
      }
    }),
  )

  const activeProductIds = new Set<string>([
    ...activeSubs.keys(),
    ...nonSubPaidProducts,
    ...openTrials.keys(),
  ])

  if (activeProductIds.size === 0) return { purchases: [] }

  const { data: products, error: productsErr } = await supabase
    .from('products')
    .select('id, title, billing_period, payment_type, recurring_interval, access_duration_days, pricing_options')
    .in('id', [...activeProductIds])
  if (productsErr) throw productsErr

  const productById = new Map(((products ?? []) as ProductRow[]).map((p) => [p.id, p]))
  const result: BuyerDeletePurchase[] = []

  for (const productId of activeProductIds) {
    const product = productById.get(productId)
    const title = product?.title ?? ''
    const activeSub = activeSubs.get(productId)

    if (activeSub) {
      result.push({
        id: latestNonTrialByProduct.get(productId)?.id ?? activeSub.id,
        title,
        access: 'paid_until',
        date: activeSub.current_period_end,
      })
      continue
    }

    if (nonSubPaidProducts.has(productId)) {
      const row = pickBestPurchase(openNonTrials.get(productId) ?? [])
      if (Number(row.amount) === 0) {
        result.push({
          id: row.id,
          title,
          access: 'free',
          date: row.access_expires_at ?? null,
        })
        continue
      }

      const isRecurring = row.pricing_payment_type
        ? row.pricing_payment_type === 'recurring'
        : Boolean(
            product && (
              accessPeriodFor(product, row.amount, row.pricing_option_id, row.pricing_payment_type) ||
              product.payment_type === 'recurring' ||
              product.billing_period
            ),
          )

      if (isRecurring) {
        result.push({
          id: row.id,
          title,
          access: 'paid_until',
          date: row.access_expires_at ?? null,
        })
      } else if (row.access_expires_at) {
        result.push({
          id: row.id,
          title,
          access: 'until',
          date: row.access_expires_at,
        })
      } else {
        result.push({
          id: row.id,
          title,
          access: 'forever',
          date: null,
        })
      }
      continue
    }

    const trial = openTrials.get(productId)
    if (trial) {
      result.push({
        id: trial.id,
        title,
        access: 'trial',
        date: trial.trial_ends_at ?? null,
      })
    }
  }

  return { purchases: result }
}

export type DeletedBuyerSnapshot = {
  first_name?: string | null
  last_name?: string | null
  nickname?: string | null
}

export type DeletedBuyerSeller = {
  creator_account_id: string
  product_ids?: string[]
  has_future_lessons?: boolean
}

export function formatDeletedBuyerName(buyer: DeletedBuyerSnapshot): string {
  const firstName = (buyer.first_name ?? '').trim()
  const lastName = (buyer.last_name ?? '').trim()
  const nickname = (buyer.nickname ?? '').trim().replace(/^@+/, '')
  if (firstName) {
    if (lastName) {
      const initial = [...lastName][0]?.toUpperCase() ?? ''
      return initial ? `${firstName} ${initial}.` : firstName
    }
    return firstName
  }
  if (nickname) return `@${nickname}`
  if (lastName) return lastName
  return ''
}

export function buyerDeletedPushTexts(name: string, hasFutureLessons: boolean): LocalizedPush {
  return {
    ru: {
      title: `Покупатель ${name} удалил(а) профиль`,
      body: hasFutureLessons ? 'Будущие уроки отменены' : '',
    },
    kk: {
      title: `Сатып алушы ${name} профилін жойды`,
      body: hasFutureLessons ? 'Болашақ сабақтар тоқтатылды' : '',
    },
    en: {
      title: `Buyer ${name} deleted their profile`,
      body: hasFutureLessons ? 'Upcoming lessons were cancelled' : '',
    },
  }
}

export async function notifySellersBuyerDeleted(
  supabase: SupabaseClient,
  sellers: DeletedBuyerSeller[],
  buyer: DeletedBuyerSnapshot,
): Promise<void> {
  const bySeller = new Map<string, boolean>()
  for (const seller of sellers) {
    if (!seller?.creator_account_id) continue
    bySeller.set(
      seller.creator_account_id,
      Boolean(bySeller.get(seller.creator_account_id)) || Boolean(seller.has_future_lessons),
    )
  }
  const name = formatDeletedBuyerName(buyer)
  for (const [creatorAccountId, hasFutureLessons] of bySeller) {
    const localized = buyerDeletedPushTexts(name, hasFutureLessons)
    const params: Record<string, string | number> = hasFutureLessons
      ? { name, lessonsCancelled: 1 }
      : { name }
    try {
      await notify(supabase, { creatorAccountId }, {
        productId: null,
        kind: 'buyer_deleted',
        title: localized.ru.title,
        body: localized.ru.body,
        params,
        localized,
      })
    } catch (err) {
      console.error('buyer_deleted notify error:', err)
    }
  }
}
