import { expectEqual, loadFunction, type Tables } from './fakeDatabase.ts'
import {
  appNotificationText,
  bookingCancelledText,
  lessonCancelledText,
  lessonMovedText,
  lessonReminderText,
  materialsUnlockedText,
  newBookingText,
  purchaseConfirmedText,
  reasonsText,
  renewalEmailHtml,
  renewalText,
  rescheduleRequestText,
  rescheduleResponseText,
} from './notificationTexts.ts'
import { LANGUAGES, parseLocalizedPush } from './pushText.ts'
import { notify } from './trial.ts'

const cancellation = { user_name: null, product_title: 'P', slot_date: '2026-12-11', slot_time: '14:00:00', cancelled_by: 'teacher' }
const request = { product_title: 'P', old_date: '2026-12-11', old_time: '14:00:00', new_date: '2026-12-12', new_time: '15:30:00' }
const reminder = { product_title: 'P', slot_date: '2026-12-11', slot_time: '14:00:00', reminder_type: '24h' }

Deno.test('every notification exists in three languages, with HH:mm time', () => {
  const texts = [
    newBookingText({ product: 'P', date: '2026-12-11', time: '14:00:00' }),
    bookingCancelledText(cancellation),
    lessonCancelledText(cancellation),
    lessonCancelledText({ ...cancellation, cancelled_by: 'creator' }),
    purchaseConfirmedText(null),
    lessonMovedText({ ...request, product_title: null }, true),
    rescheduleRequestText(request, 'student'),
    rescheduleRequestText(request, 'teacher'),
    ...[true, false].flatMap((ok) => (['student', 'teacher'] as const).map((to) => rescheduleResponseText(request, ok, to))),
    materialsUnlockedText(['A'], null),
    materialsUnlockedText(['A', 'B'], null),
    ...['24h', '2h'].flatMap((reminder_type) => [true, false].map((seller) => lessonReminderText({ ...reminder, reminder_type }, seller))),
    renewalText('P', '2026-12-11T00:00:00Z'),
  ]
  for (const text of texts) {
    expectEqual(parseLocalizedPush(text), text, text.ru.title)
    expectEqual(new Set(LANGUAGES.map((l) => text[l].title + text[l].body)).size, 3, `translated: ${text.ru.title}`)
    if (/\d\d:\d\d:\d\d|undefined|null|\bNaN\b/.test(JSON.stringify(text))) throw new Error(JSON.stringify(text))
    if (/[а-яё]/i.test(text.en.title + text.en.body)) throw new Error(`Cyrillic in English: ${text.en.body}`)
  }
})

Deno.test('dates and picked reasons are translated, own words are kept', () => {
  expectEqual(LANGUAGES.map((l) => lessonReminderText(reminder, false)[l].body), [
    '"P" состоится 11 декабря в 14:00', '"P": 11 желтоқсан, 14:00', '"P" is on 11 December at 14:00',
  ], 'dates')
  expectEqual(reasonsText(['Изменились планы', 'Кестем өзгерді', 'Своё'], 'en'), 'Plans changed, My schedule changed, Своё', 'reasons')
  if (!renewalEmailHtml('P', '2026-12-11T00:00:00Z', 'https://x', 'en').includes('11 December 2026')) throw new Error('email date')
})

Deno.test('each device gets the push in its own language', async () => {
  const { privateKey } = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'],
  ) as CryptoKeyPair
  const pkcs8 = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', privateKey))))
  Deno.env.set('FCM_PROJECT_ID', 'test')
  Deno.env.set('FCM_CLIENT_EMAIL', 'push@test')
  Deno.env.set('FCM_PRIVATE_KEY', `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----`)
  const purchaseChange = await loadFunction(() => import('../notify-purchase-change/index.ts'))
  const db: Tables = {
    simple_purchases: [{ id: 'order', product: { title: 'P' } }],
    push_tokens: ['ru', 'kk', 'en', null].map((language, i) => ({
      id: `t${i}`, user_id: 'ann', user_role: 'student', fcm_token: `device-${language}`, language,
    })),
  }
  const { status } = await purchaseChange(db, 'service', {
    type: 'UPDATE',
    record: { id: 'order', status: 'completed', buyer_profile_id: 'ann' },
    old_record: { status: 'pending' },
  })
  expectEqual(status, 200, 'status')
  // The fake database stores every POST by the last part of its address.
  const sent = db['messages:send'].map((row) => row.message as { token: string; data: { title: string } })
  expectEqual(sent.map((m) => [m.token, m.data.title]), [
    ['device-ru', 'Доступ открыт!'],
    ['device-kk', 'Қолжетімділік ашылды!'],
    ['device-en', 'Access is open!'],
    ['device-null', 'Доступ открыт!'],
  ], 'titles')
})

Deno.test('waiting list, seat and trial notifications are pushed in three languages', async () => {
  const kinds = [
    'payment_allowed', 'waitlist_removed', 'waitlist_left', 'seat_opened', 'seats_auto_opened', 'seats_free', 'trial_ended', 'trial_ending',
  ]
  for (const kind of kinds) {
    const text = appNotificationText(kind, { product: 'P', name: 'N', count: 2 })!
    expectEqual(parseLocalizedPush(text), text, kind)
    expectEqual(new Set(LANGUAGES.map((l) => text[l].title)).size, 3, `translated: ${kind}`)
    if (/[а-яё]|undefined/i.test(text.en.title + text.en.body)) throw new Error(`Not English: ${kind}`)
  }
  expectEqual(appNotificationText('unknown'), null, 'unknown kind')

  // Every notification the functions send has its text here.
  const root = new URL('../', import.meta.url)
  for (const file of ['_shared/trial.ts', 'checkout/index.ts', 'manage-products/index.ts']) {
    const source = await Deno.readTextFile(new URL(file, root))
    for (const [, kind] of source.matchAll(/kind: '([a-z]+_[a-z_]+)'/g)) {
      if (!kinds.includes(kind)) throw new Error(`No push text for "${kind}" (${file})`)
    }
  }
})

Deno.test('notify sends the push with all languages', async () => {
  const sent: Record<string, unknown>[] = []
  const realFetch = globalThis.fetch
  Deno.env.set('SUPABASE_URL', 'http://test')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'key')
  globalThis.fetch = ((_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)))
    return Promise.resolve(new Response('{}'))
  }) as typeof fetch
  try {
    const db = { from: () => ({ insert: () => Promise.resolve({ error: null }) }) }
    await notify(db as never, { buyerProfileId: 'b' }, {
      kind: 'seat_opened', title: 'Место освободилось!', params: { product: 'P' },
    })
  } finally {
    globalThis.fetch = realFetch
  }
  expectEqual(parseLocalizedPush(sent[0]?.localized)?.en.title, 'A seat opened up!', 'push text')
})
