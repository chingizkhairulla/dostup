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
