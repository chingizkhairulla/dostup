import { expectEqual, loadFunction, type Row, scheduleTables, type Tables } from '../_shared/fakeDatabase.ts'

const remind = await loadFunction(() => import('./index.ts'))
const submitReceipt = await loadFunction(() => import('../submit-payment-receipt/index.ts'))
const manageProducts = await loadFunction(() => import('../manage-products/index.ts'))

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()

const waiting = (id: string, buyer: string, seller: string, hours: number, sent = 0): Row => ({
  id, product_id: seller, buyer_profile_id: buyer, simple_user_id: null, status: 'pending', amount: 1000, is_trial: false,
  seller_notified_at: hoursAgo(hours), seller_reminders_sent: sent, product: { creator_account_id: seller },
})

const withPurchases = (...purchases: Row[]): Tables => ({ ...scheduleTables(), simple_purchases: purchases })

const pushes = (tables: Tables) => (tables['send-push-notification'] ?? []).map((push) =>
  [push.creatorAccountId, (push.localized as Record<string, Row>).ru.title])

const run = async (tables: Tables) => {
  tables['send-push-notification'] = []
  expectEqual((await remind(tables, 'service', {})).status, 200, 'status')
  return pushes(tables)
}

const ONE = 'Покупатель всё ещё ждёт доступ'

Deno.test('only the scheduler can start reminders', async () => {
  const tables = withPurchases(waiting('p', 'ann', 'a', 2))
  expectEqual((await remind(tables, 'seller-a', {})).status, 401, 'status')
  expectEqual(tables.simple_purchases[0].seller_reminders_sent, 0, 'counter')
})

Deno.test('a seller is reminded after one hour and after five, then never', async () => {
  const purchase = waiting('p', 'ann', 'a', 0.9)
  const tables = withPurchases(purchase)
  expectEqual(await run(tables), [], 'before an hour')
  purchase.seller_notified_at = hoursAgo(1.1)
  expectEqual(await run(tables), [['a', ONE]], 'after an hour')
  expectEqual(await run(tables), [], 'ten minutes later')
  purchase.seller_notified_at = hoursAgo(5.1)
  expectEqual(await run(tables), [['a', ONE]], 'after five hours')
  purchase.seller_notified_at = hoursAgo(50)
  expectEqual(await run(tables), [], 'much later')
})

Deno.test('a late run sends one reminder, not two', async () => {
  const tables = withPurchases(waiting('p', 'ann', 'a', 6))
  expectEqual([await run(tables), await run(tables)], [[['a', ONE]], []], 'reminders')
})

Deno.test('several buyers make one reminder per seller', async () => {
  const tables = withPurchases(
    waiting('1', 'ann', 'a', 2), waiting('2', 'bob', 'a', 6, 1), waiting('3', 'eve', 'a', 1.5), waiting('4', 'eve', 'b', 2),
  )
  expectEqual(await run(tables), [['a', 'Всё ещё ждут доступ: 3'], ['b', ONE]], 'reminders')
})

Deno.test('answered purchases are skipped', async () => {
  const confirmed = { ...waiting('1', 'ann', 'a', 2), status: 'completed' }
  const withoutReceipt = { ...waiting('2', 'bob', 'a', 2), seller_notified_at: null }
  expectEqual(await run(withPurchases(confirmed, withoutReceipt)), [], 'reminders')
})

Deno.test('a rejected receipt stops reminders', async () => {
  const tables = withPurchases(waiting('p', 'ann', 'a', 2))
  tables.payment_submissions = [{ id: 's', purchase_id: 'p', verification_status: 'manual_review' }]
  const { status } = await manageProducts(tables, 'seller-a', { action: 'update_purchase', purchaseId: 'p', updates: { status: 'rejected' } })
  expectEqual([status, tables.payment_submissions[0].verification_status], [200, 'rejected'], 'answer')
  expectEqual(await run(tables), [], 'reminders')
})

Deno.test('a receipt notifies the seller once and starts the countdown', async () => {
  const purchase = { ...waiting('p', 'ann', 'a', 0, 2), seller_notified_at: null }
  const tables = withPurchases(purchase)
  tables.products[0].published = true
  const send = (content: string) => {
    const form = new FormData()
    form.set('sessionToken', 'ann')
    form.set('purchaseId', 'p')
    form.set('file', new File([content], 'receipt.png', { type: 'image/png' }))
    return submitReceipt(tables, 'ann', form)
  }
  const first = await send('one')
  expectEqual([first.status, first.data.verification_status], [200, 'manual_review'], 'first receipt')
  expectEqual(pushes(tables), [['a', 'Новый покупатель ждёт доступ']], 'first push')
  expectEqual([typeof purchase.seller_notified_at, purchase.seller_reminders_sent], ['string', 0], 'countdown')
  const notifiedAt = purchase.seller_notified_at
  await send('two')
  expectEqual([pushes(tables).length, purchase.seller_notified_at === notifiedAt], [1, true], 'second receipt')
})

Deno.test('pending purchase of a deleted buyer does not trigger reminders', async () => {
  const tables = withPurchases(waiting('p-del', 'deleted-buyer', 'a', 2))
  expectEqual(await run(tables), [], 'no reminders for deleted buyer')
})
