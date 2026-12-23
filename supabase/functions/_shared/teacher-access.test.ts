import { expectEqual, loadFunction, type Row, scheduleTables, type Tables } from './fakeDatabase.ts'
import { authorizeUpload } from './s3.ts'

const products = await loadFunction(() => import('../manage-products/index.ts'))
const schedules = await loadFunction(() => import('../manage-schedules/index.ts'))
const materials = await loadFunction(() => import('../manage-materials/index.ts'))
const uploadRights = await loadFunction(() => {
  Deno.serve(async (req) => Response.json(await authorizeUpload(await req.json())))
  return Promise.resolve()
})

const withNamesake = (): Tables => {
  const db = scheduleTables()
  db.profiles.find((profile) => profile.id === 'eve')!.display_name = 'Name teacher'
  return db
}

const upload = (db: Tables, who: string) => uploadRights(db, who, { role: 'teacher', productId: 'a' })

Deno.test('the name of a teacher gives no rights', async () => {
  const db = withNamesake()
  expectEqual((await schedules(db, 'eve', { action: 'me' })).data.role, 'student', 'role')
  expectEqual((await products(db, 'eve', { action: 'list' })).status, 403, 'products')
  expectEqual((await materials(db, 'eve', { action: 'list', productId: 'a' })).status, 403, 'materials')
  expectEqual((await schedules(db, 'eve', { action: 'create_schedule', productId: 'a', title: 'x' })).status, 403, 'schedule')
  expectEqual((await upload(db, 'eve')).data.ok, false, 'upload')
})

Deno.test('a linked teacher keeps the rights under any name', async () => {
  const db = scheduleTables()
  db.profiles.find((profile) => profile.id === 'teacher')!.display_name = 'New name'
  expectEqual((await schedules(db, 'teacher', { action: 'me' })).data.role, 'teacher', 'role')
  const { data } = await products(db, 'teacher', { action: 'list' })
  expectEqual(data.products.map((product: Row) => product.id), ['a'], 'products')
  expectEqual((await upload(db, 'teacher')).data.ok, true, 'upload')
})

Deno.test('a teacher works only with linked products', async () => {
  const db = scheduleTables()
  expectEqual((await uploadRights(db, 'teacher', { role: 'teacher', productId: 'b' })).data.ok, false, 'upload to another product')
  db.product_teachers = []
  expectEqual((await schedules(db, 'teacher', { action: 'me' })).data.role, 'student', 'role after removal')
  expectEqual((await upload(db, 'teacher')).data.ok, false, 'upload after removal')
})
