import { buyerHasProductAccess, buyerProductAccess, isSubscriptionProduct } from './subscription.ts'
import { expectEqual } from './fakeDatabase.ts'

type FakeRow = Record<string, unknown>

function makeFakeClient(tables: Record<string, FakeRow[]>) {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = []
      const execute = () =>
        (tables[table] ?? []).filter((row) => filters.every(([col, val]) => row[col] === val))
      const builder = {
        select() {
          return builder
        },
        eq(col: string, val: unknown) {
          filters.push([col, val])
          return builder
        },
        maybeSingle() {
          return Promise.resolve({ data: execute()[0] ?? null, error: null })
        },
        then(
          onfulfilled?: (value: { data: FakeRow[]; error: null }) => unknown,
          onrejected?: (reason: unknown) => unknown,
        ) {
          return Promise.resolve({ data: execute(), error: null as null }).then(onfulfilled, onrejected)
        },
      }
      return builder
    },
  } as unknown as Parameters<typeof buyerProductAccess>[0]
}

Deno.test('expired subscription in memberships denies access even with completed purchase', async () => {
  const db = makeFakeClient({
    products: [{ id: 'p-mem', category_id: 'c-mem', categories: { slug: 'memberships' } }],
    simple_purchases: [{
      product_id: 'p-mem',
      buyer_profile_id: 'u1',
      status: 'completed',
      is_trial: false,
      trial_ends_at: null,
      access_expires_at: null,
    }],
    subscriptions: [{
      product_id: 'p-mem',
      buyer_profile_id: 'u1',
      status: 'active',
      current_period_end: '2020-01-01T00:00:00.000Z',
    }],
  })
  expectEqual(await isSubscriptionProduct(db, 'p-mem'), true, 'isSubscriptionProduct')
  expectEqual(await buyerHasProductAccess(db, 'u1', 'p-mem'), false, 'buyerHasProductAccess')
  expectEqual((await buyerProductAccess(db, 'u1')).has('p-mem'), false, 'buyerProductAccess')
})

Deno.test('active subscription in memberships grants access', async () => {
  const db = makeFakeClient({
    products: [{ id: 'p-mem', category_id: 'c-mem', categories: { slug: 'memberships' } }],
    simple_purchases: [{
      product_id: 'p-mem',
      buyer_profile_id: 'u1',
      status: 'completed',
      is_trial: false,
      trial_ends_at: null,
      access_expires_at: null,
    }],
    subscriptions: [{
      product_id: 'p-mem',
      buyer_profile_id: 'u1',
      status: 'active',
      current_period_end: '2099-01-01T00:00:00.000Z',
    }],
  })
  expectEqual(await buyerHasProductAccess(db, 'u1', 'p-mem'), true, 'buyerHasProductAccess')
  expectEqual((await buyerProductAccess(db, 'u1')).get('p-mem'), 'full', 'buyerProductAccess')
})
