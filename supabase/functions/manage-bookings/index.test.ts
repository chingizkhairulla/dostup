import { expectEqual, loadFunction, type Row, scheduleTables } from '../_shared/fakeDatabase.ts'

const call = await loadFunction(() => import('./index.ts'))

const ids = (data: { requests?: Row[] }) => (data.requests ?? []).map((request) => request.id)

Deno.test('move requests are listed only for own schedules', async () => {
  const list = async (who: string, filter: Row = {}) =>
    ids((await call(scheduleTables(), who, { action: 'list_reschedule_requests', ...filter })).data)
  expectEqual(await list('seller-a', { productIds: ['a'] }), ['from-student', 'from-seller'], 'own')
  expectEqual(await list('seller-a', { productIds: ['a'], requestedBy: 'student' }), ['from-student'], 'from students')
  expectEqual(await list('seller-b', { productIds: ['a'] }), [], 'product of another seller')
  expectEqual(await list('seller-b', { scheduleIds: ['schedule-a'] }), [], 'schedule of another seller')
  expectEqual(await list('seller-b'), [], 'without a filter')
  expectEqual(await list('teacher', { scheduleIds: ['schedule-a'] }), [], 'teacher')
})

Deno.test('only the other side can answer a move request', async () => {
  const answer = async (action: string, who: string, requestId: string) => {
    const tables = scheduleTables()
    const { status } = await call(tables, who, { action, requestId })
    return [status, tables.reschedule_requests.find((request) => request.id === requestId)?.status]
  }
  for (const [action, result] of [['approve_reschedule', 'approved'], ['reject_reschedule', 'rejected']]) {
    expectEqual(await answer(action, 'ann', 'from-student'), [403, 'pending'], `${action}: own request of the student`)
    expectEqual(await answer(action, 'seller-a', 'from-seller'), [403, 'pending'], `${action}: own request of the seller`)
    expectEqual(await answer(action, 'eve', 'from-seller'), [403, 'pending'], `${action}: another student`)
    expectEqual(await answer(action, 'seller-b', 'from-student'), [403, 'pending'], `${action}: another seller`)
    expectEqual(await answer(action, 'seller-a', 'from-student'), [200, result], `${action}: seller`)
    expectEqual(await answer(action, 'bob', 'from-seller'), [200, result], `${action}: student`)
  }
})

Deno.test('an approved request moves the lesson once', async () => {
  const tables = scheduleTables()
  const approve = () => call(tables, 'seller-a', { action: 'approve_reschedule', requestId: 'from-student' })
  expectEqual((await approve()).status, 200, 'first answer')
  const { date, start_time, end_time } = tables.time_slots[0]
  expectEqual([date, start_time, end_time], ['2098-05-02', '12:00:00', '13:00:00'], 'slot')
  tables.time_slots[0].date = '2098-07-01'
  expectEqual([(await approve()).status, tables.time_slots[0].date], [409, '2098-07-01'], 'second answer')
})

Deno.test('a request without a product does not skip the check', async () => {
  const tables = scheduleTables()
  tables.reschedule_requests[0].product_id = null
  expectEqual((await call(tables, 'seller-b', { action: 'approve_reschedule', requestId: 'from-student' })).status, 403, 'approve')
  expectEqual((await call(tables, 'seller-b', { action: 'cancel_reschedule_request', requestId: 'from-student' })).status, 403, 'cancel')
  expectEqual(tables.reschedule_requests.length, 2, 'requests')
})

Deno.test('a student asks to move only an own booking', async () => {
  const tables = scheduleTables()
  const ask = (who: string) => call(tables, who, {
    action: 'create_reschedule_request', bookingId: 'booking-ann', newDate: '2098-05-03', newTime: '15:00',
    scheduleId: 'schedule-b', productId: 'b', productTitle: 'Fake', oldDate: '2000-01-01',
  })
  expectEqual((await ask('eve')).status, 403, 'another student')
  expectEqual((await ask('ann')).status, 200, 'own booking')
  const { schedule_id, product_id, product_title, old_date, requested_by } = tables.reschedule_requests.at(-1) ?? {}
  expectEqual(
    [schedule_id, product_id, product_title, old_date, requested_by],
    ['schedule-a', 'a', 'Product a', '2098-05-01', 'student'],
    'request',
  )
})

Deno.test('a seller asks every student of an own slot', async () => {
  const tables = scheduleTables()
  tables.reschedule_requests = []
  const ask = (slotId: string) => call(tables, 'seller-a', {
    action: 'create_reschedule_request', slotId, scheduleId: 'schedule-a', newDate: '2098-05-03', newStartTime: '15:00',
  })
  expectEqual((await ask('slot-b')).status, 403, 'slot of another seller')
  expectEqual((await ask('slot-a')).status, 200, 'own slot')
  expectEqual(tables.reschedule_requests.map((request) => request.simple_user_id), ['ann', 'bob'], 'students')
})

Deno.test('a seller moves only own slots', async () => {
  const tables = scheduleTables()
  const move = (who: string, slotId: string) => call(tables, who, {
    action: 'reschedule_slot', slotId, scheduleId: 'schedule-a', newDate: '2098-05-03', newStartTime: '15:00', newEndTime: '16:00',
  })
  expectEqual([(await move('seller-a', 'slot-b')).status, tables.time_slots[1].date], [403, '2098-05-01'], 'slot of another seller')
  expectEqual([(await move('ann', 'slot-a')).status, tables.time_slots[0].date], [403, '2098-05-01'], 'student')
  expectEqual([(await move('seller-a', 'slot-a')).status, tables.time_slots[0].date], [200, '2098-05-03'], 'own slot')
  expectEqual(tables.booking_reschedules.map((row) => row.simple_user_id), ['ann', 'bob'], 'students')
})

Deno.test('a cancellation shows who really cancelled', async () => {
  const cancel = async (who: string) => {
    const tables = scheduleTables()
    const { status } = await call(tables, who, { action: 'cancel', bookingId: 'booking-ann', cancelledBy: 'creator' })
    return [status, tables.booking_cancellations[0]?.cancelled_by ?? null, tables.simple_bookings.length]
  }
  expectEqual(await cancel('ann'), [200, 'student', 2], 'student')
  expectEqual(await cancel('seller-a'), [200, 'creator', 2], 'seller')
  expectEqual(await cancel('eve'), [403, null, 3], 'another student')
  expectEqual(await cancel('teacher'), [403, null, 3], 'teacher of another schedule')
})

// Booking through the function itself, as the buyer's "Записаться" does.
const bookingTables = (trial: 'lesson' | 'period' | null) => {
  const tables = scheduleTables()
  const slot = (id: string, start: string) => ({
    id, schedule_id: 'schedule-a', date: '2098-06-01', start_time: start, end_time: start.replace(/^(\d\d)/, (h) => String(Number(h) + 1).padStart(2, '0')),
    is_available: true, max_participants: 1,
  })
  tables.time_slots.push(slot('slot-1', '10:00:00'), slot('slot-2', '12:00:00'), slot('slot-3', '15:00:00'))
  tables.simple_bookings = []
  tables.simple_purchases = [{
    product_id: 'a', buyer_profile_id: 'ann', status: 'completed', is_trial: trial !== null,
    trial_ends_at: trial === 'period' ? '2099-01-01T00:00:00Z' : null, access_expires_at: null,
  }]
  if (trial) Object.assign(tables.products[0], { trial_mode: trial, trial_days: 7, has_free_trial: true })
  return tables
}
const book = (tables: ReturnType<typeof scheduleTables>, slot: string) =>
  call(tables, 'ann', { action: 'create', scheduleId: 'schedule-a', timeSlotId: slot })

for (const trial of ['lesson', 'period'] as const) {
  Deno.test(`${trial} trial: one booking, the next one only after cancelling`, async () => {
    const tables = bookingTables(trial)
    const first = await book(tables, 'slot-1')
    expectEqual(first.status, 200, 'first time')
    const second = await book(tables, 'slot-2')
    expectEqual([second.status, second.data.code], [409, 'trial_one_slot'], 'second time')
    expectEqual(tables.simple_bookings.map((b) => b.time_slot_id), ['slot-1'], 'the first booking stays')
    expectEqual((await call(tables, 'ann', { action: 'cancel', bookingId: first.data.booking.id })).status, 200, 'cancelled')
    expectEqual((await book(tables, 'slot-2')).status, 200, 'another time after cancelling')
    expectEqual(tables.simple_bookings.map((b) => b.time_slot_id), ['slot-2'], 'one booking')
  })

  Deno.test(`${trial} trial: two taps at once leave one booking`, async () => {
    const tables = bookingTables(trial)
    const results = await Promise.all([book(tables, 'slot-1'), book(tables, 'slot-2'), book(tables, 'slot-3')])
    expectEqual(tables.simple_bookings.length, 1, 'one booking')
    expectEqual(results.filter((r) => r.status === 200).length, 1, 'one accepted')
  })
}

Deno.test('a paid buyer books several times', async () => {
  const tables = bookingTables(null)
  for (const slot of ['slot-1', 'slot-2', 'slot-3']) expectEqual((await book(tables, slot)).status, 200, slot)
  expectEqual(tables.simple_bookings.length, 3, 'three bookings')
})
