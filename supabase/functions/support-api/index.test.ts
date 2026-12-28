import { expectEqual, loadFunction, type Row, scheduleTables, type Tables } from '../_shared/fakeDatabase.ts'

const support = await loadFunction(() => import('./index.ts'))
const upload = await loadFunction(() => import('../support-upload/index.ts'))
const register = await loadFunction(() => import('../register-creator/index.ts'))

const thread = (id: string, user_type: string, user_ref: string) => ({
  id, user_type, user_ref, display_name: user_ref, unread_for_user: 2, unread_for_moderator: 0,
})

const tables = (): Tables => ({
  ...scheduleTables(),
  creator_accounts: [
    { id: 'a', login: 'a', profile_id: 'seller-profile', display_name: 'Shop A' },
    { id: 'b', login: 'b', profile_id: null, display_name: 'Shop B' },
  ],
  support_threads: [thread('thread-a', 'creator', 'a'), thread('thread-ann', 'student', 'ann'), thread('thread-gone', 'creator', 'gone')],
  support_messages: [
    { id: 'm1', thread_id: 'thread-a', sender: 'user', text: 'from a' },
    { id: 'm2', thread_id: 'thread-ann', sender: 'user', text: 'from ann' },
  ],
})

const asSeller = { user_type: 'creator', user_ref: 'a', display_name: 'Shop A' }
const asAnn = { user_type: 'student', user_ref: 'ann', display_name: 'Ann' }
const texts = (data: { messages?: Row[] }) => (data.messages ?? []).map((message) => message.text)

Deno.test('support does not open without signing in', async () => {
  const db = tables()
  for (const action of ['get_thread', 'unread', 'send_message']) {
    for (const claimed of [asSeller, asAnn]) {
      expectEqual((await support(db, 'nobody', { action, ...claimed, text: 'hi' })).status, 401, action)
    }
  }
  expectEqual((await support(db, 'nobody', { action: 'notify_new_topic', topic_name: 'x' })).status, 401, 'topic')
  expectEqual((await upload(db, 'nobody', new FormData())).status, 401, 'file')
  expectEqual([db.support_threads.length, db.support_messages.length, db['send-push-notification']?.length ?? 0], [3, 2, 0], 'nothing written')
})

Deno.test('everyone sees only their own thread, whoever they claim to be', async () => {
  const db = tables()
  const read = async (who: string, claimed: Row) => texts((await support(db, who, { action: 'get_thread', ...claimed })).data)
  expectEqual(await read('seller-a', asSeller), ['from a'], 'seller')
  expectEqual(await read('ann', asAnn), ['from ann'], 'buyer')
  expectEqual(await read('eve', asAnn), [], 'another buyer')
  expectEqual(await read('eve', asSeller), [], 'buyer as a seller')
  expectEqual(await read('seller-b', asSeller), [], 'another seller')
  expectEqual((await support(db, 'eve', { action: 'unread', ...asAnn })).data.unread, 0, 'unread of another buyer')
})

Deno.test('a message goes to the thread and under the name of its author', async () => {
  const db = tables()
  expectEqual((await support(db, 'eve', { action: 'send_message', ...asSeller, text: 'hello' })).status, 200, 'status')
  const own = db.support_threads.find((row) => row.user_ref === 'eve')
  expectEqual([own?.user_type, own?.display_name], ['student', 'Name eve'], 'thread')
  expectEqual(db.support_messages.at(-1)?.thread_id, own?.id, 'message')
  expectEqual(db['send-push-notification'].at(-1)?.title, 'Новое сообщение: Name eve', 'push')
})

Deno.test('messages become read ten seconds before the greeting', async () => {
  const readWhenReplyIn = async (seconds: number) => {
    const db = tables()
    Object.assign(db.support_threads[1], { auto_reply_at: new Date(Date.now() + seconds * 1000).toISOString() })
    const { data } = await support(db, 'ann', { action: 'get_thread', ...asAnn })
    return Boolean(data.messages[0].read_at)
  }
  expectEqual([await readWhenReplyIn(20), await readWhenReplyIn(5)], [false, true], 'read')
})

Deno.test('a seller signed in by profile keeps the same thread', async () => {
  const db = tables()
  db.profiles.push({ id: 'seller-profile', type: 'creator', display_name: 'Shop A' })
  db.creator_sessions.push({ token: 'profile-session', creator_name: 'a', profile_id: 'seller-profile', expires_at: '2099-01-01T00:00:00Z' })
  expectEqual(texts((await support(db, 'profile-session', { action: 'get_thread' })).data), ['from a'], 'messages')
})

Deno.test('a file goes to the thread of its author', async () => {
  const db = tables()
  const form = new FormData()
  Object.entries({ sessionToken: 'ann', ...asSeller }).forEach(([key, value]) => form.set(key, value))
  form.set('file', new File(['x'], 'photo.png', { type: 'image/png' }))
  const { status, data } = await upload(db, 'ann', form)
  expectEqual([status, data.attachment.path.split('/')[0]], [200, 'thread-ann'], 'path')
})

Deno.test('a new seller cannot take a login with an old support thread', async () => {
  const { status } = await register(tables(), 'nobody', { login: 'gone', password: 'password', accountType: 'course_creator', recoveryPhone: '+77001234567' })
  expectEqual(status, 409, 'status')
})
