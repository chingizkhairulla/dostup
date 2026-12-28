import { expectEqual, loadFunction, type Tables } from '../_shared/fakeDatabase.ts'

const run = await loadFunction(() => import('./index.ts'))

Deno.test('process-subscriptions skips renewal push, email, and trial notices for deleted buyer', async () => {
  const reminderDate = new Date()
  reminderDate.setDate(reminderDate.getDate() + 3)
  const reminderDay = reminderDate.toISOString().slice(0, 10)
  const tables: Tables = {
    profiles: [],
    products: [{ id: 'p-1', title: 'Абонемент', slug: 'sub-1' }],
    subscriptions: [
      {
        id: 'sub-del',
        product_id: 'p-1',
        buyer_profile_id: 'deleted-buyer',
        status: 'active',
        current_period_end: `${reminderDay}T12:00:00.000Z`,
        renewal_reminder_sent_at: null,
      },
    ],
    simple_purchases: [
      {
        id: 'sp-trial-revoked',
        product_id: 'p-1',
        buyer_profile_id: null,
        status: 'revoked',
        is_trial: true,
        trial_ends_at: '2020-01-01T00:00:00.000Z',
        trial_end_notified_at: null,
      },
    ],
    product_applications: [],
    app_notifications: [],
    'send-push-notification': [],
  }
  const res = await run(tables, 'service', {})
  expectEqual(res.status, 200, 'status')
  expectEqual(res.data.remindersSent, 0, 'no renewal reminders sent')
  expectEqual((tables['send-push-notification'] ?? []).length, 0, 'no pushes sent')
  expectEqual(tables.app_notifications.length, 0, 'no trial notifications sent')
})
