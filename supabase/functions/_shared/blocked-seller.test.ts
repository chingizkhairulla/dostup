import { expectEqual, loadFunction, scheduleTables, type Tables } from './fakeDatabase.ts'
import { endSellerSessions } from './profiles.ts'
import { serviceClient } from './session.ts'

const products = await loadFunction(() => import('../manage-products/index.ts'))
const announcements = await loadFunction(() => import('../manage-announcements/index.ts'))
const materialToken = await loadFunction(() => import('../create-material-token/index.ts'))
const productMedia = await loadFunction(() => import('../upload-product-media/index.ts'))
const profile = await loadFunction(() => import('../manage-profile/index.ts'))
const session = await loadFunction(() => import('../validate-creator-session/index.ts'))
const endSessions = await loadFunction(() => {
  Deno.serve(async (req) => {
    const { creatorId } = await req.json()
    return Response.json(await endSellerSessions(serviceClient(), creatorId))
  })
  return Promise.resolve()
})

const withSeller = (blocked: boolean): Tables => {
  const db = scheduleTables()
  Object.assign(db.creator_accounts[0], { profile_id: 'seller', is_blocked: blocked })
  db.creator_sessions[0].profile_id = 'seller'
  db.profiles.push({ id: 'seller', type: 'creator', display_name: 'Seller', auth_user_id: 'auth' })
  return db
}

const requests: [string, (db: Tables) => Promise<{ status: number }>, number][] = [
  ['products', (db) => products(db, 'seller-a', { action: 'list' }), 401],
  ['announcements', (db) => announcements(db, 'seller-a', { action: 'create', productId: 'a', contentHtml: 'x' }), 401],
  ['material token', (db) => materialToken(db, 'seller-a', { path: 'a/file.pdf' }), 403],
  ['product media', (db) => productMedia(db, 'seller-a', { productId: 'a', kind: 'file' }), 401],
  ['profile', (db) => profile(db, 'seller-a', { action: 'get_handle', token: 'seller-a', profileId: 'seller' }), 403],
]

for (const [name, request, status] of requests) {
  Deno.test(`a blocked seller gets a refusal: ${name}`, async () => {
    const allowed = (await request(withSeller(false))).status
    if (allowed === status) throw new Error(`a working seller got ${allowed}`)
    expectEqual((await request(withSeller(true))).status, status, 'status')
  })
}

Deno.test('the session of a blocked seller is not valid', async () => {
  expectEqual((await session(withSeller(true), 'seller-a', { token: 'seller-a' })).data.valid, false, 'valid')
})

Deno.test('blocking ends every session of the seller and only theirs', async () => {
  const db = withSeller(true)
  db.creator_sessions.push({ token: 'phone', creator_name: 'A', profile_id: null, expires_at: '2099-01-01T00:00:00Z' })
  await endSessions(db, 'service', { creatorId: 'a' })
  expectEqual(db.creator_sessions.map((row) => row.token), ['seller-b', 'ann', 'bob', 'eve', 'teacher'], 'left')
})
