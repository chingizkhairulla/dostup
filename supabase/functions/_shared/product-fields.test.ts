import { expectEqual, loadFunction, scheduleTables } from './fakeDatabase.ts'

const products = await loadFunction(() => import('../manage-products/index.ts'))
const checkout = await loadFunction(() => import('../checkout/index.ts'))

Deno.test('a seller edits only the fields of the form', async () => {
  const db = scheduleTables()
  Object.assign(db.products[0], { moderation_locked: true, is_demo: false, price: 100 })
  const { status } = await products(db, 'seller-a', {
    action: 'update', id: 'a',
    updates: { title: 'New', price: 200, previousPrice: 100, moderation_locked: false, is_demo: true, creator_account_id: 'b', archived_at: 'x' },
  })
  expectEqual(status, 200, 'status')
  const { title, price, moderation_locked, is_demo, creator_account_id, archived_at } = db.products[0]
  expectEqual({ title, price, moderation_locked, is_demo, creator_account_id, archived_at },
    { title: 'New', price: 200, moderation_locked: true, is_demo: false, creator_account_id: 'a', archived_at: null }, 'product')
  expectEqual((await products(db, 'seller-a', { action: 'update', id: 'a', updates: { is_demo: true } })).status, 400, 'nothing to edit')
})

for (const status of ['completed', 'revoked']) {
  Deno.test(`a trial does not touch a paid purchase: ${status}`, async () => {
    const db = scheduleTables()
    Object.assign(db.products[0], { is_active: true, has_free_trial: true, trial_mode: 'period', trial_days: 7 })
    Object.assign(db.simple_purchases[0], { status, amount: 5000 })
    const before = structuredClone(db.simple_purchases)
    const trial = await checkout(db, 'ann', { action: 'activate_trial', productId: 'a', firstName: 'Ann', lastName: 'Lee' })
    expectEqual(trial.status, 409, 'status')
    expectEqual(db.simple_purchases, before, 'purchases')
  })
}
