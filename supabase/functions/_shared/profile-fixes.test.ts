import { expectEqual, loadFunction, type Row, scheduleTables } from './fakeDatabase.ts'

const products = await loadFunction(() => import('../manage-products/index.ts'))
const checkout = await loadFunction(() => import('../checkout/index.ts'))
const schedules = await loadFunction(() => import('../manage-schedules/index.ts'))
const bookings = await loadFunction(() => import('../manage-bookings/index.ts'))
const { PUBLIC_COLUMNS, CHECKOUT_COLUMNS } = await import('./session.ts')

const DAY = 24 * 60 * 60 * 1000
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString()
const daysLeft = (value: unknown) => value == null ? null : Math.round((Date.parse(String(value)) - Date.now()) / DAY)
const name = { firstName: 'eve', lastName: 'lee' }

Deno.test('a product that became free is taken at once, without a payment method', async () => {
  const db = scheduleTables()
  Object.assign(db.products[0], { is_active: true, price: 0, pricing_options: [] })
  db.simple_purchases = [] // the fake database does not read the "or" filter of get_my_purchase
  db.simple_purchases.push({ id: 'old-order', product_id: 'a', buyer_profile_id: 'eve', status: 'pending', amount: 49000, is_trial: false })
  const mine = await checkout(db, 'eve', { action: 'get_my_purchase', productId: 'a' })
  expectEqual([mine.data.purchase, mine.data.renewal], [null, null], 'the old price is not asked for')
  const { status, data } = await checkout(db, 'eve', { action: 'create_purchase', productId: 'a', ...name })
  expectEqual([status, data.purchase.id, data.purchase.status, data.purchase.amount], [200, 'old-order', 'completed', 0], 'taken')
})

Deno.test('an order with a receipt under review is not touched when the product becomes free', async () => {
  const db = scheduleTables()
  Object.assign(db.products[0], { is_active: true, price: 0, pricing_options: [] })
  db.simple_purchases.push({ id: 'paid', product_id: 'a', buyer_profile_id: 'eve', status: 'pending', amount: 49000, is_trial: false })
  db.payment_submissions = [{ id: 's', purchase_id: 'paid', verification_status: 'manual_review' }]
  const { data } = await checkout(db, 'eve', { action: 'create_purchase', productId: 'a', ...name })
  expectEqual([data.purchase.status, data.purchase.amount], ['pending', 49000], 'order')
})

Deno.test('expired paid access to a product that became free is given again', async () => {
  const db = scheduleTables()
  Object.assign(db.products[0], { is_active: true, price: 0, pricing_options: [] })
  db.simple_purchases.splice(1)
  Object.assign(db.simple_purchases[0], { id: 'ended', amount: 49000, access_expires_at: inDays(-3) })
  expectEqual((await checkout(db, 'ann', { action: 'get_my_purchase', productId: 'a' })).data.purchase, null, 'form is shown')
  const { data } = await checkout(db, 'ann', { action: 'create_purchase', productId: 'a', ...name })
  expectEqual([data.purchase.status, data.purchase.amount, data.purchase.id === 'ended'], ['completed', 0, false], 'new access')
})

Deno.test('the group link is a web address and is not in the public columns', async () => {
  const db = scheduleTables()
  const save = (telegram_link: unknown) => products(db, 'seller-a', { action: 'update', id: 'a', updates: { telegram_link } })
  expectEqual((await save(' https://t.me/+abc ')).status, 200, 'link')
  expectEqual(db.products[0].telegram_link, 'https://t.me/+abc', 'saved')
  for (const bad of ['группа', 't.me/abc', 'javascript:alert(1)', 5]) expectEqual((await save(bad)).status, 400, String(bad))
  expectEqual((await save(null)).status, 200, 'off')
  expectEqual(db.products[0].telegram_link, null, 'removed')
  for (const columns of [PUBLIC_COLUMNS, CHECKOUT_COLUMNS]) expectEqual(/telegram_link|group_link/.test(columns), false, 'public columns')
})

Deno.test('a buyer sees only the schedules of products they have', async () => {
  const db = scheduleTables()
  Object.assign(db.products[1], { creator_account_id: 'a' })
  Object.assign(db.schedules[1], { product: { title: 'b', creator_account_id: 'a' } })
  const { data } = await schedules(db, 'ann', { action: 'student_list_schedules', productIds: ['a', 'b'] })
  const list = data.schedules as Row[]
  expectEqual([...new Set(list.map((s) => s.product_id))], ['a'], 'own product only')
  expectEqual(list.every((s) => String(s.accessible_product_ids) === 'a'), true, 'product of the slots')
  const foreign = await bookings(db, 'ann', { action: 'create', scheduleId: 'schedule-b', timeSlotId: 'slot-b' })
  expectEqual(foreign.status, 403, 'slots of another product')
})

for (const mode of ['lesson', 'period']) {
  const onTrial = () => {
    const db = scheduleTables()
    Object.assign(db.products[0], { trial_mode: mode, trial_days: 7, has_free_trial: true })
    Object.assign(db.simple_purchases[0], { id: 'trial', is_trial: true, trial_ends_at: mode === 'period' ? '2099-01-01T00:00:00Z' : null })
    db.simple_bookings = [{
      id: 'first', time_slot_id: 'slot-a', schedule_id: 'schedule-a', buyer_profile_id: 'ann', status: 'confirmed',
      time_slots: { date: '2098-05-01', start_time: '10:00:00' },
    }]
    return db
  }
  Deno.test(`${mode} trial: only one time, another one only after cancelling`, async () => {
    const { trialBookingCheck } = await import('./trial.ts')
    const { serviceClient } = await import('./session.ts')
    const check = async (db: ReturnType<typeof onTrial>) => {
      let result: unknown
      const run = await loadFunction(() => {
        Deno.serve(async () => {
          result = await trialBookingCheck(serviceClient(), 'ann', 'a', { date: '2098-05-02', start_time: '12:00:00' })
          return Response.json({})
        })
        return Promise.resolve()
      })
      await run(db, 'ann', {})
      return result as { ok: boolean; code?: string }
    }
    const db = onTrial()
    expectEqual((await check(db)).code, 'trial_one_slot', 'a future booking is not moved')
    db.simple_bookings[0].time_slots = { date: '2020-05-01', start_time: '10:00:00' }
    expectEqual((await check(db)).code, 'trial_one_slot', 'after the first one took place')
    db.simple_bookings = []
    expectEqual(await check(db), { ok: true, trial: true }, 'after cancelling')
  })

  Deno.test(`${mode} trial: two bookings at the same moment leave one`, async () => {
    const { keepOneTrialBooking } = await import('./trial.ts')
    const { serviceClient } = await import('./session.ts')
    const db = onTrial()
    db.simple_bookings[0].created_at = '2098-01-01T00:00:00.000Z'
    db.simple_bookings.push({
      id: 'second', time_slot_id: 'slot-a2', schedule_id: 'schedule-a', buyer_profile_id: 'ann', status: 'confirmed',
      created_at: '2098-01-01T00:00:00.001Z',
    })
    const results: unknown[] = []
    const run = await loadFunction(() => {
      Deno.serve(async () => {
        results.push(await keepOneTrialBooking(serviceClient(), 'ann', 'a', 'second'))
        results.push(await keepOneTrialBooking(serviceClient(), 'ann', 'a', 'first'))
        return Response.json({})
      })
      return Promise.resolve()
    })
    await run(db, 'ann', {})
    expectEqual(db.simple_bookings.map((b) => b.id), ['first'], 'the first one stays')
    expectEqual(results.map((r) => (r as { ok: boolean }).ok), [false, true], 'the later one is refused')
  })
}

Deno.test('waiting list: opened payments follow the automatic closing', async () => {
  const db = scheduleTables()
  Object.assign(db.products[0], { trial_mode: 'period', trial_days: 7, waitlist_auto_open: false, waitlist_pay_days: 7, max_buyers: 1 })
  db.product_applications = [{ id: 'app', product_id: 'a', buyer_profile_id: 'eve', status: 'closed', applied_at: '2026-12-01T00:00:00Z' }]
  const deadline = () => daysLeft(db.product_applications[0].pay_until)
  const settings = (patch: Row) => products(db, 'seller-a', { action: 'waitlist_settings', productId: 'a', ...patch })
  await products(db, 'seller-a', { action: 'decide_application', applicationId: 'app', decision: 'allow' })
  expectEqual([db.product_applications[0].status, deadline()], ['allowed', null], 'off: open until the seller closes it')
  await settings({ autoOpen: true })
  expectEqual(deadline(), 7, 'on')
  await settings({ payDays: 3 })
  expectEqual(deadline(), 3, 'other number of days')
  await settings({ autoOpen: false })
  expectEqual(deadline(), null, 'off again')
})

Deno.test('waiting list: seats go to those who applied first', async () => {
  const db = scheduleTables()
  Object.assign(db.products[0], { trial_mode: 'period', trial_days: 7, waitlist_pay_days: 7, max_buyers: 7 })
  // Six people, two seats are taken by ann and bob, five are free.
  db.product_applications = [4, 1, 6, 3, 2, 5].map((day) => ({
    id: `app-${day}`, product_id: 'a', buyer_profile_id: `p${day}`, status: 'closed',
    applied_at: `2026-12-0${day}T00:00:00Z`, decided_at: `2026-12-1${7 - day}T00:00:00Z`,
  })).sort((a, b) => a.applied_at.localeCompare(b.applied_at))
  await products(db, 'seller-a', { action: 'waitlist_settings', productId: 'a', autoOpen: true })
  const left = db.product_applications.filter((a) => a.status === 'closed').map((a) => a.id)
  expectEqual(left, ['app-6'], 'the last to apply stays')
  expectEqual((db.app_notifications ?? []).filter((n) => n.kind === 'seat_opened').length, 5, 'told')
})

Deno.test('removed from the waiting list or left it: gone from both sides', async () => {
  for (const status of ['removed', 'left']) {
    const db = scheduleTables()
    Object.assign(db.products[0], { is_active: true, trial_mode: 'period', trial_days: 7, price: 100 })
    Object.assign(db.simple_purchases[0], { id: 'trial', is_trial: true, trial_ends_at: inDays(5) })
    db.product_applications = [{ id: 'app', product_id: 'a', buyer_profile_id: 'ann', status: 'closed', applied_at: inDays(-1) }]
    const done = status === 'removed'
      ? await products(db, 'seller-a', { action: 'decide_application', applicationId: 'app', decision: 'remove' })
      : await checkout(db, 'ann', { action: 'leave_waitlist', productId: 'a' })
    expectEqual([done.status, db.product_applications[0].status], [200, status], status)
    const seller = (await products(db, 'seller-a', { action: 'list_purchases' })).data.purchases as Row[]
    expectEqual(seller.some((p) => p.buyer_profile_id === 'ann'), false, `${status}: buyers of the seller`)
    expectEqual((await products(db, 'seller-a', { action: 'list_applications' })).data.applications, [], `${status}: waiting list`)
    const own = await checkout(db, 'ann', { action: 'list_my_purchases', includeRenewable: true })
    expectEqual(own.data.purchases, [], `${status}: purchases of the buyer`)
    for (const action of ['create_purchase', 'activate_trial', 'apply']) {
      expectEqual((await checkout(db, 'ann', { action, productId: 'a', ...name })).status >= 400, true, `${status}: ${action}`)
    }
  }
})

Deno.test('no seats: an expired subscription may be bought again, access closed by the seller may not', async () => {
  for (const [status, expected] of [['completed', 200], ['revoked', 409]] as const) {
    const db = scheduleTables()
    Object.assign(db.products[0], { is_active: true, price: 100, max_buyers: 1 })
    Object.assign(db.simple_purchases[0], { id: 'own', status, amount: 100, pricing_payment_type: 'recurring', access_expires_at: inDays(-3) })
    Object.assign(db.products[0], { payment_type: 'recurring', recurring_interval: 'month', access_duration_days: 30 })
    const buy = await checkout(db, 'ann', { action: 'create_purchase', productId: 'a', renew: true, ...name })
    expectEqual(buy.status, expected, status)
  }
})

Deno.test('a slot that has already started is not added', async () => {
  const add = (date: string) => schedules(scheduleTables(), 'seller-a', {
    action: 'create_slots', scheduleId: 'schedule-a', slots: [{ schedule_id: 'schedule-a', date, start_time: '10:00:00', end_time: '11:00:00' }],
  })
  const past = await add('2020-05-01')
  expectEqual([past.status, past.data.error], [400, 'slot_in_past'], 'past')
  expectEqual((await add('2098-05-03')).status, 200, 'future')
})
