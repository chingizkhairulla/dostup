import { expectEqual, loadFunction, scheduleTables } from './fakeDatabase.ts'

const exchange = await loadFunction(() => import('../exchange-auth-session/index.ts'))

async function signIn(email: string) {
  const db = { ...scheduleTables(), moderator_sessions: [], auth_users: [{ id: crypto.randomUUID(), email }] }
  const { data } = await exchange(db, 'nobody', { access_token: 'jwt' })
  return { token: data.moderatorToken, sessions: db.moderator_sessions as { token: string }[] }
}

Deno.test('the support mailbox gets a moderator session', async () => {
  const { token, sessions } = await signIn('Dostup.Support@gmail.com')
  expectEqual(typeof token, 'string', 'token')
  expectEqual(sessions.map((row) => row.token), [token], 'saved session')
})

Deno.test('nobody else becomes a moderator', async () => {
  for (const email of ['ann@test.kz', 'dostup.support@gmail.com.evil.kz', 'xdostup.support@gmail.com']) {
    const { token, sessions } = await signIn(email)
    expectEqual([token ?? null, sessions.length], [null, 0], email)
  }
})
