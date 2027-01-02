import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { buyerHasProductAccess, onPurchaseCompleted } from './subscription.ts'

type Row = Record<string, unknown>

const option = (id: string, recurring_interval: string | null, price: number, access_duration_days: number | null = null) => ({
  id, recurring_interval, price, access_duration_days, payment_type: recurring_interval ? 'recurring' : 'one_time',
})
const options = [
  option('month', '1m', 5000), option('year', '1y', 50000), option('week', '7d', 1000),
  option('ten', 'custom', 2000, 10), option('once', null, 90000),
]

async function buy(product: Row, purchase: Row) {
  const tables: Record<string, Row[]> = {
    products: [{ id: 'p', payment_type: 'recurring', recurring_interval: '1m', billing_period: null, categories: { slug: 'subscriptions' }, ...product }],
    simple_purchases: [{ product_id: 'p', is_trial: false, trial_ends_at: null, access_expires_at: null, ...purchase }],
    subscriptions: [],
  }
  const db = createClient('http://localhost', 'test', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const req = new Request(input, init)
        const rows = tables[new URL(req.url).pathname.split('/').pop()!]
        if (req.method === 'POST') rows.push(await req.json())
        const single = req.headers.get('accept')?.includes('vnd.pgrst.object')
        return Response.json(single ? rows[0] ?? null : rows)
      },
    },
  })
  await onPurchaseCompleted(db, { product_id: 'p', buyer_profile_id: 'b', amount: 1, ...purchase })
  const sub = tables.subscriptions[0]
  const days = sub && Math.round((Date.parse(String(sub.current_period_end)) - Date.now()) / 86_400_000)
  return { access: await buyerHasProductAccess(db, 'b', 'p'), period: sub?.billing_period ?? null, days: days ?? null }
}

const cases: [string, Row, Row, string | null, [number, number] | null][] = [
  ['month', { pricing_options: options }, { pricing_option_id: 'month', pricing_payment_type: 'recurring' }, 'month', [28, 31]],
  ['a year bought next to a month', { pricing_options: options }, { pricing_option_id: 'year', pricing_payment_type: 'recurring' }, 'year', [365, 366]],
  ['7 days', { pricing_options: options }, { pricing_option_id: 'week', pricing_payment_type: 'recurring' }, '7d', [7, 7]],
  ['a custom number of days', { pricing_options: options }, { pricing_option_id: 'ten', pricing_payment_type: 'recurring' }, 'custom', [10, 10]],
  ['paid once', { pricing_options: options }, { pricing_option_id: 'once', pricing_payment_type: 'one_time' }, null, null],
  ['an old product without options', { billing_period: 'quarter', recurring_interval: 'quarter' }, { pricing_payment_type: 'recurring' }, 'quarter', [89, 92]],
]

for (const [name, product, purchase, period, range] of cases) {
  Deno.test(`a paid subscription opens access: ${name}`, async () => {
    const got = await buy(product, purchase)
    const daysOk = range ? got.days !== null && got.days >= range[0] && got.days <= range[1] : got.days === null
    if (!got.access || got.period !== period || !daysOk) throw new Error(JSON.stringify(got))
  })
}
