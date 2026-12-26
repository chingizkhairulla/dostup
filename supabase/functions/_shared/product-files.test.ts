import { expectEqual, loadFunction, scheduleTables } from './fakeDatabase.ts'
import { extractProductId, isProductFile, parseS3Path } from './s3.ts'

Deno.env.set('AWS_S3_BUCKET', 'files')

const materials = await loadFunction(() => import('../manage-materials/index.ts'))
const materialUrl = await loadFunction(() => import('../get-material-url/index.ts'))
const materialToken = await loadFunction(() => import('../create-material-token/index.ts'))

Deno.test('only our bucket and plain paths are read', () => {
  expectEqual(parseS3Path('s3://files/a/1.pdf'), { bucket: 'files', key: 'a/1.pdf' }, 'own bucket')
  for (const path of ['s3://other/a/1.pdf', 's3://files/a/../b/1.pdf', 's3://files//a/1.pdf', 's3://files']) {
    expectEqual(parseS3Path(path), null, path)
    expectEqual(extractProductId(path), null, path)
  }
  expectEqual(extractProductId('a/../b/1.pdf'), null, 'storage path')
  expectEqual(extractProductId('s3://files/teacher-t/a/1.pdf'), 'a', 'teacher file')
})

Deno.test('a file belongs to the product from its path', () => {
  expectEqual(isProductFile('s3://files/a/1.pdf', 'a'), true, 'own')
  expectEqual(isProductFile('s3://files/b/1.pdf', 'a'), false, 'other product')
  expectEqual(isProductFile('b/1.pdf', 'a'), false, 'other product in storage')
  expectEqual(isProductFile('https://youtube.com/watch', 'a'), true, 'link')
  expectEqual(isProductFile(undefined, 'a'), true, 'no file')
})

Deno.test('a seller cannot attach a file of another product', async () => {
  const db = scheduleTables()
  const create = (file_url: string) =>
    materials(db, 'seller-a', { action: 'create', material: { product_id: 'a', title: 'x', file_url } })
  expectEqual((await create('s3://files/a/1.pdf')).status, 200, 'own file')
  expectEqual((await create('s3://files/b/1.pdf')).status, 400, 'other file')
  const id = db.materials[0].id
  const update = (updates: Record<string, unknown>) => materials(db, 'seller-a', { action: 'update', id, updates })
  expectEqual((await update({ title: 'y' })).status, 200, 'title')
  expectEqual((await update({ file_url: 'b/1.pdf' })).status, 400, 'other file on update')
  expectEqual((await update({ cover_url: 's3://files/b/1.png' })).status, 400, 'other cover on update')
})

Deno.test('an old record with a file of another product opens nothing', async () => {
  const db = scheduleTables()
  db.materials = [{ id: 'm', product_id: 'a', title: 'x', file_url: 'b/1.pdf', deleted_at: null }]
  expectEqual((await materialUrl(db, 'seller-a', { materialId: 'm' })).status, 403, 'url')
  expectEqual((await materialToken(db, 'seller-a', { path: 'b/1.pdf' })).status, 403, 'token')
  expectEqual((await materialToken(db, 'seller-a', { path: 's3://other/a/1.pdf' })).status, 403, 'other bucket')
  expectEqual((await materialToken(db, 'seller-a', { path: 's3://files/a/1.pdf' })).status, 200, 'own')
})
