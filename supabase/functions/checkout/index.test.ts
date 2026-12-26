import { expectEqual, loadFunction, type Row, scheduleTables, type Tables } from '../_shared/fakeDatabase.ts'

const checkout = await loadFunction(() => import('./index.ts'))
const approve = await loadFunction(() => import('../approve-purchase/index.ts'))

const month = { id: 'month', payment_type: 'recurring', recurring_interval: '1m', price: 5000 }
const once = { id: 'month', payment_type: 'one_time', recurring_interval: null, price: 90000 }
const year = { id: 'month', payment_type: 'recurring', recurring_interval: '1y', price: 50000 }

const sell = (product: Row, option: Row) =>
  Object.assign(product, option, { id: 'a', billing_period: null, pricing_options: [option] })

const shop = (slug = 'subscriptions') => {
  const tables: Tables = { ...scheduleTables(), simple_purchases: [], subscriptions: [] }
  const product = tables.products[0]
  Object.assign(product, { is_active: true, is_paused: false, categories: { slug } })
  sell(product, month)
  return { tables, product }
}

const order = async (tables: Tables, renew = false) => {
  const { data } = await checkout(tables, 'ann', { action: 'create_purchase', productId: 'a', firstName: 'Ann', lastName: 'Lee', renew })
  return data.purchase as Row
}

const confirm = (tables: Tables, purchase: Row) => approve(tables, 'seller-a', { purchaseId: purchase.id })

const daysLeft = (end: unknown) => Math.round((Date.parse(String(end)) - Date.now()) / 86_400_000)

const expectMonths = (tables: Tables, months: number) => {
  const days = daysLeft(tables.subscriptions[0]?.current_period_end)
  if (!(days >= months * 28 && days <= months * 31)) throw new Error(`expected ${months} months, got ${days} days`)
}

Deno.test('one payment gives one period, however many times it is approved', async () => {
  const { tables } = shop()
  const purchase = await order(tables)
  for (let i = 0; i < 3; i++) expectEqual((await confirm(tables, purchase)).status, 200, 'status')
  expectMonths(tables, 1)
})

Deno.test('approving again opens a subscription that was not opened the first time', async () => {
  const { tables } = shop()
  const purchase = await order(tables)
  await confirm(tables, purchase)
  tables.subscriptions = []
  await confirm(tables, purchase)
  expectMonths(tables, 1)
})

for (const [name, option] of [['one-time', once], ['yearly', year]] as const) {
  Deno.test(`the buyer gets the month they paid for after the product became ${name}`, async () => {
    const { tables, product } = shop()
    const purchase = await order(tables)
    sell(product, option)
    await confirm(tables, purchase)
    expectMonths(tables, 1)
  })

  Deno.test(`a month is renewed as a month after the product became ${name}`, async () => {
    const { tables, product } = shop()
    await confirm(tables, await order(tables))
    sell(product, option)
    const renewal = await order(tables, true)
    expectEqual([renewal.amount, renewal.pricing_days], [5000, 30], 'renewal')
    await confirm(tables, renewal)
    expectMonths(tables, 2)
  })
}

Deno.test('a new price for current buyers comes with its new period', async () => {
  const { tables, product } = shop()
  await confirm(tables, await order(tables))
  sell(product, year)
  tables.subscriptions[0].next_price = 50000
  const renewal = await order(tables, true)
  expectEqual([renewal.amount, renewal.pricing_interval], [50000, '1y'], 'renewal')
})

Deno.test('a product outside subscriptions keeps the paid period too', async () => {
  const { tables, product } = shop('courses')
  const purchase = await order(tables)
  sell(product, once)
  await confirm(tables, purchase)
  expectEqual(daysLeft(tables.simple_purchases[0].access_expires_at), 30, 'days')
})

Deno.test('a one-time purchase stays open for good', async () => {
  const { tables, product } = shop()
  sell(product, once)
  const purchase = await order(tables)
  await confirm(tables, purchase)
  await confirm(tables, purchase)
  expectEqual([purchase.pricing_interval, tables.subscriptions.length], [null, 0], 'purchase')
})
