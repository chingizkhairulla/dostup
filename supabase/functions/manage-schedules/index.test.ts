import { expectEqual, loadFunction, type Row, scheduleTables } from '../_shared/fakeDatabase.ts'

const call = await loadFunction(() => import('./index.ts'))

const people = (data: { bookings?: Row[] }) =>
  (data.bookings ?? []).map((booking) => (booking.user as Row | null)?.name ?? null)

Deno.test('names of booked students are shown only to the owner of the schedule', async () => {
  const list = async (who: string) => {
    const { data } = await call(scheduleTables(), who, { action: 'list_bookings_for_slots', slotIds: ['slot-a', 'slot-b'] })
    return people(data)
  }
  expectEqual(await list('seller-a'), ['Name ann', 'Name bob'], 'seller')
  expectEqual(await list('ann'), ['Name ann', null], 'student')
  expectEqual(await list('teacher'), [], 'teacher of another schedule')
  expectEqual(await list('eve'), ['Name eve'], 'student of another product')
})

Deno.test('a student sees that a place is taken without knowing by whom', async () => {
  const { data } = await call(scheduleTables(), 'ann', { action: 'list_bookings_for_slots', slotIds: ['slot-a'] })
  expectEqual(
    data.bookings.map((booking: Row) => [booking.status, booking.simple_user_id, booking.buyer_profile_id]),
    [['confirmed', 'ann', 'ann'], ['confirmed', null, null]],
    'bookings',
  )
})

Deno.test('slots cannot be added to a schedule of another seller', async () => {
  const tables = scheduleTables()
  const slot = (schedule_id: string, start_time: string) => ({ schedule_id, date: '2098-06-01', start_time, end_time: '23:00:00' })
  const mixed = await call(tables, 'seller-a', {
    action: 'create_slots', slots: [slot('schedule-a', '10:00:00'), slot('schedule-b', '11:00:00')],
  })
  expectEqual([mixed.status, tables.time_slots.length], [400, 3], 'mixed schedules')

  const own = await call(tables, 'seller-a', {
    action: 'create_slots', slots: [{ ...slot('schedule-a', '10:00:00'), id: 'slot-b', created_at: 'x' }],
  })
  expectEqual([own.status, tables.time_slots.at(-1)?.id === 'slot-b', tables.time_slots.at(-1)?.schedule_id], [200, false, 'schedule-a'], 'own')
})

Deno.test('a slot keeps its schedule when it is edited', async () => {
  const tables = scheduleTables()
  const edit = (who: string, slotId: string, updates: Row) => call(tables, who, { action: 'update_slot', slotId, updates })
  expectEqual((await edit('seller-a', 'slot-a', { schedule_id: 'schedule-b' })).status, 400, 'only the schedule')
  expectEqual((await edit('seller-a', 'slot-a', { title: 'New', schedule_id: 'schedule-b' })).status, 200, 'title')
  expectEqual([tables.time_slots[0].title, tables.time_slots[0].schedule_id], ['New', 'schedule-a'], 'slot')
  expectEqual((await edit('seller-a', 'slot-b', { title: 'New' })).status, 403, 'slot of another seller')
  expectEqual((await edit('teacher', 'slot-a', { title: 'New' })).status, 403, 'slot of the seller')
  expectEqual((await edit('teacher', 'slot-teacher', { title: 'New' })).status, 200, 'own slot of the teacher')
})

Deno.test('a schedule cannot be moved to another product', async () => {
  const tables = scheduleTables()
  const { status } = await call(tables, 'seller-a', {
    action: 'update_schedule', id: 'schedule-a', updates: { title: 'New', product_id: 'b', created_at: 'x' },
  })
  expectEqual([status, tables.schedules[0].title, tables.schedules[0].product_id], [200, 'New', 'a'], 'schedule')
  expectEqual('created_at' in tables.schedules[0], false, 'extra field')
})

Deno.test('students are named when their slot is deleted', async () => {
  const tables = scheduleTables()
  const { status } = await call(tables, 'seller-a', { action: 'delete_slot_with_bookings', slotId: 'slot-a' })
  expectEqual(status, 200, 'status')
  expectEqual(
    tables.booking_cancellations.map((row) => [row.simple_user_id, row.user_name]),
    [['ann', 'Name ann'], ['bob', 'Name bob']],
    'cancellations',
  )
})

Deno.test('Google Meet is not available to students or for another account', async () => {
  expectEqual((await call(scheduleTables(), 'ann', { action: 'create_google_meet_link' })).status, 403, 'student')
  const state = btoa(JSON.stringify({ userId: 'b' }))
  const { status } = await call(scheduleTables(), 'seller-a', { action: 'save_google_meet_token', code: 'code', state })
  expectEqual(status, 403, 'state of another account')
})

Deno.test('slots of any schedule of the seller suit every product a buyer has from them', async () => {
  const tables = scheduleTables()
  tables.products.push({ ...tables.products[0], id: 'a2', title: 'Product a2' })
  tables.simple_purchases.push({ ...tables.simple_purchases[0], product_id: 'a2' })
  tables.schedules.push({ ...tables.schedules[0], id: 'schedule-a2', product_id: 'a2' })
  const { data } = await call(tables, 'ann', { action: 'student_list_schedules', productIds: ['a', 'a2'] })
  const products = (id: string) => data.schedules.find((s: Row) => s.id === id)?.accessible_product_ids
  expectEqual([products('schedule-a'), products('schedule-a2')], [['a', 'a2'], ['a', 'a2']], 'shared schedules')
  expectEqual(products('schedule-teacher'), ['a'], 'a teacher\'s schedule stays with its product')
  expectEqual(products('schedule-b'), undefined, 'another seller')
})
