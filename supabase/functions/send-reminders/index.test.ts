import { expectEqual, loadFunction, type Tables } from '../_shared/fakeDatabase.ts'

const run = await loadFunction(() => import('./index.ts'))

Deno.test('send-reminders skips deleted buyer and marks reminder sent without push', async () => {
  const tables: Tables = {
    profiles: [],
    simple_users: [],
    simple_bookings: [{ id: 'b-1', buyer_profile_id: null, simple_user_id: null }],
    booking_reminders: [
      {
        id: 'rem-del',
        booking_id: 'b-1',
        simple_user_id: 'deleted-buyer',
        reminder_type: '24h',
        scheduled_at: '2020-01-01T00:00:00.000Z',
        product_title: 'Уроки',
        slot_date: '2099-05-10',
        slot_time: '14:00:00',
        sent_at: null,
        target_role: 'student',
      },
    ],
    'send-push-notification': [],
  }
  const res = await run(tables, 'service', {})
  expectEqual(res.status, 200, 'status')
  expectEqual((tables['send-push-notification'] ?? []).length, 0, 'no push sent')
  expectEqual(typeof tables.booking_reminders[0].sent_at, 'string', 'marked sent')
})

Deno.test('send-reminders sends push to existing buyer', async () => {
  const tables: Tables = {
    profiles: [{ id: 'buyer-1', type: 'buyer' }],
    simple_users: [],
    simple_bookings: [{ id: 'b-2', buyer_profile_id: 'buyer-1', simple_user_id: null }],
    booking_reminders: [
      {
        id: 'rem-ok',
        booking_id: 'b-2',
        simple_user_id: 'buyer-1',
        reminder_type: '24h',
        scheduled_at: '2020-01-01T00:00:00.000Z',
        product_title: 'Уроки',
        slot_date: '2099-05-10',
        slot_time: '14:00:00',
        sent_at: null,
        target_role: 'student',
      },
    ],
    'send-push-notification': [],
  }
  const res = await run(tables, 'service', {})
  expectEqual(res.status, 200, 'status')
  expectEqual((tables['send-push-notification'] ?? []).length, 1, 'push sent')
  expectEqual(tables['send-push-notification'][0].userId, 'buyer-1', 'recipient')
  expectEqual(typeof tables.booking_reminders[0].sent_at, 'string', 'marked sent')
})
