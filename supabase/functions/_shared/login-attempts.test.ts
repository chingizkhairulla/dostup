import { expectEqual, loadFunction, type Tables } from './fakeDatabase.ts'
import { hashPassword } from './password.ts'

const verifyCreator = await loadFunction(() => import('../verify-creator-password/index.ts'))
const verifyModerator = await loadFunction(() => import('../verify-moderator-password/index.ts'))
const changePassword = await loadFunction(() => import('../change-creator-password/index.ts'))

const password_hash = await hashPassword('right-password')
const tables = (): Tables => ({
  creator_accounts: [{ id: 'a', login: 'Seller', account_type: 'course_creator', password_hash }],
  auth_attempts: [],
  creator_sessions: [],
  moderator_sessions: [],
  profiles: [],
})

Deno.test('a seller is locked out after five wrong passwords', async () => {
  const db = tables()
  const login = async (password: string) =>
    (await verifyCreator(db, '', { creatorName: 'Seller', password })).data.success
  expectEqual(await login('right-password'), true, 'right password')
  expectEqual(db.auth_attempts.length, 0, 'attempts after a successful login')
  for (let i = 0; i < 5; i++) expectEqual(await login('wrong'), false, 'wrong password')
  expectEqual(await login('right-password'), false, 'right password after five failures')
  expectEqual(db.auth_attempts.length, 5, 'blocked attempts are not counted')
})

Deno.test('parallel guesses do not get around the limit', async () => {
  const db = tables()
  const attempts = await Promise.all(
    Array.from({ length: 20 }, () => verifyCreator(db, '', { creatorName: 'Seller', password: 'right-password' })),
  )
  expectEqual(attempts.filter(({ data }) => data.success).length <= 5, true, 'successful logins')
})

Deno.test('no shared password opens an unknown account', async () => {
  Deno.env.set('CREATOR_PASSWORD_HASH', 'shared-password')
  try {
    const db = tables()
    const { data } = await verifyCreator(db, '', { creatorName: 'Nobody', password: 'shared-password' })
    expectEqual([data.success, db.creator_sessions.length], [false, 0], 'login')
  } finally {
    Deno.env.delete('CREATOR_PASSWORD_HASH')
  }
})

Deno.test('the moderator login is limited and does not depend on seller logins', async () => {
  Deno.env.set('MODERATOR_PASSWORD', 'panel-password')
  try {
    const db = tables()
    const login = async (name: string, password: string) =>
      (await verifyModerator(db, '', { login: name, password })).data.success
    for (let i = 0; i < 6; i++) await login('seller', 'wrong')
    expectEqual([await login('Moderator', 'panel-password'), db.auth_attempts.length], [true, 0], 'right password')
    for (let i = 0; i < 5; i++) await login('moderator', 'wrong')
    expectEqual(await login('moderator', 'panel-password'), false, 'after five failures')
    expectEqual(db.moderator_sessions.length, 1, 'sessions')
  } finally {
    Deno.env.delete('MODERATOR_PASSWORD')
  }
})

Deno.test('changing the password shares the limit with the login', async () => {
  const db = tables()
  const change = async (creatorName: string, currentPassword: string) =>
    (await changePassword(db, '', { creatorName, currentPassword, newPassword: 'new-password' })).status
  for (let i = 0; i < 5; i++) expectEqual(await change('SELLER', 'wrong'), 401, 'wrong password')
  expectEqual(await change('seller', 'right-password'), 429, 'right password after five failures')
  expectEqual((await verifyCreator(db, '', { creatorName: 'Seller', password: 'right-password' })).data.success, false, 'login')
  db.auth_attempts = []
  expectEqual(await change('seller', 'right-password'), 200, 'right password')
  expectEqual((await verifyCreator(db, '', { creatorName: 'Seller', password: 'new-password' })).data.success, true, 'new password')
})
