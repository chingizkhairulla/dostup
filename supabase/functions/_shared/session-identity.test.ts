import { expectEqual, loadFunction, type Row, type Tables } from './fakeDatabase.ts'

const register = await loadFunction(() => import('../register-creator/index.ts'))
const switchProfile = await loadFunction(() => import('../switch-profile/index.ts'))
const validate = await loadFunction(() => import('../validate-creator-session/index.ts'))
const createProfile = await loadFunction(() => import('../create-profile/index.ts'))
const manageProfile = await loadFunction(() => import('../manage-profile/index.ts'))

const VICTIM = '00000000-0000-4000-8000-000000000001'
const NEWCOMER = '00000000-0000-4000-8000-000000000002'
const EXPIRES = '2099-01-01T00:00:00Z'
const session = (token: string, creator_name: string, profile_id: string | null = null, auth_user_id: string | null = null) =>
  ({ token, creator_name, profile_id, auth_user_id, expires_at: EXPIRES })
const profile = (id: string, auth_user_id: string, type: string) =>
  ({ id, auth_user_id, type, display_name: `Name ${id}`, created_at: '2026-01-01T00:00:00Z' })

const tables = (): Tables => ({
  creator_sessions: [
    session('forged-onboarding', `onboarding:${VICTIM}`),
    session('forged-buyer', 'buyer:victim-buyer'),
    session('newcomer', `onboarding:${NEWCOMER}`, null, NEWCOMER),
    session('buyer', 'buyer:victim-buyer', 'victim-buyer'),
    session('seller', 'seller'),
  ],
  creator_accounts: [
    { id: 'account', login: 'seller', profile_id: 'victim-seller', auth_user_id: VICTIM, account_type: 'course_creator', is_blocked: false },
  ],
  products: [{ id: 'orphan', creator_id: 'Former' }],
  profiles: [profile('victim-buyer', VICTIM, 'buyer'), profile('victim-seller', VICTIM, 'creator')],
})

const FORGED = ['forged-onboarding', 'forged-buyer']

Deno.test('a login cannot look like a session of someone else', async () => {
  const signUp = async (login: unknown) => {
    const db = tables()
    const { status } = await register(db, 'nobody', { login, password: 'password', accountType: 'course_creator', recoveryPhone: '+77001234567' })
    return [status, db.creator_accounts.length]
  }
  for (const login of [`onboarding:${VICTIM}`, 'buyer:victim-buyer', ' BUYER:x', 'a:b', 'a b', 'a%', 'a', 'админ', 'a'.repeat(81), null]) {
    expectEqual(await signUp(login), [400, 1], String(login))
  }
  expectEqual(await signUp('SELLER'), [409, 1], 'login of another seller')
  expectEqual(await signUp('former'), [409, 1], 'login that still owns products')
  expectEqual(await signUp(' New.seller-1 '), [200, 2], 'free login')
})

Deno.test('a session name does not open the profile of someone else', async () => {
  for (const token of FORGED) {
    const db = tables()
    for (const body of [{ profileId: 'victim-seller' }, { profileId: 'victim-buyer' }, { createType: 'buyer' }]) {
      expectEqual((await switchProfile(db, 'nobody', { token, ...body })).status, 401, `switch ${token}`)
    }
    const { data } = await validate(db, 'nobody', { token })
    expectEqual([data.profileId, data.email, data.profiles, data.needsOnboarding ?? false], [null, null, [], false], `validate ${token}`)
    expectEqual((await createProfile(db, 'nobody', { token, profileType: 'creator', displayName: 'Fake' })).status, 403, `create ${token}`)
    expectEqual((await manageProfile(db, 'nobody', { token, action: 'get_handle', profileId: 'victim-buyer' })).status, 401, `manage ${token}`)
    expectEqual(db.creator_sessions.length, tables().creator_sessions.length, `no new sessions for ${token}`)
  }
})

Deno.test('own profiles still open', async () => {
  for (const [token, active] of [['buyer', 'victim-buyer'], ['seller', 'victim-seller']]) {
    const db = tables()
    expectEqual((await validate(db, 'nobody', { token })).data.profileId, active, `validate ${token}`)
    expectEqual((await manageProfile(db, 'nobody', { token, action: 'get_handle', profileId: active })).status, 200, `manage ${token}`)
    const { status, data } = await switchProfile(db, 'nobody', { token, profileId: 'victim-seller' })
    expectEqual([status, data.profileId], [200, 'victim-seller'], `switch ${token}`)
  }
})

Deno.test('a newcomer finishes signing up', async () => {
  const db = tables()
  const { data } = await validate(db, 'nobody', { token: 'newcomer' })
  expectEqual([data.valid, data.needsOnboarding], [true, true], 'role picker')
  expectEqual((await switchProfile(db, 'nobody', { token: 'newcomer', profileId: 'victim-buyer' })).status, 403, 'profile of someone else')
  const created = await createProfile(db, 'nobody', { token: 'newcomer', profileType: 'buyer', displayName: 'New' })
  expectEqual([created.status, created.data.success], [200, true], 'profile created')
  expectEqual((db.profiles.at(-1) as Row).auth_user_id, NEWCOMER, 'owner')
})

Deno.test('a newcomer creates a seller profile without a display name', async () => {
  const db = tables()
  const created = await createProfile(db, 'nobody', { token: 'newcomer', profileType: 'creator', displayName: '', nickname: 'new_seller' })
  expectEqual([created.status, created.data.success, created.data.displayName], [200, true, ''], 'seller created')
  const saved = db.profiles.at(-1) as Row
  expectEqual([saved.auth_user_id, saved.type, saved.display_name], [NEWCOMER, 'creator', ''], 'saved seller')
})
