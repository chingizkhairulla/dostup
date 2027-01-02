import { expectEqual, loadFunction, type Tables } from '../_shared/fakeDatabase.ts'

const cleanup = await loadFunction(() => import('./index.ts'))

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

const tables = (files: string[]): Tables => ({
  expired_payment_receipts: files as unknown as Tables[string],
  payment_submissions: [
    { id: 'old', created_at: daysAgo(400) },
    { id: 'new', created_at: daysAgo(300) },
  ],
})

Deno.test('only the scheduler can clean up receipts', async () => {
  const data = tables(['a.pdf'])
  expectEqual((await cleanup(data, 'seller-a', {})).status, 401, 'status')
  expectEqual(data.payment_submissions.length, 2, 'receipts')
  expectEqual(data.removed_files, undefined, 'files')
})

Deno.test('files and receipts older than a year are removed', async () => {
  const files = Array.from({ length: 150 }, (_, index) => `receipt-${index}.pdf`)
  const data = tables(files)
  const result = await cleanup(data, 'service', {})
  expectEqual(result, { status: 200, data: { files: 150, receipts: 1 } }, 'result')
  expectEqual(data.removed_files.map((file) => file.name), files, 'files')
  expectEqual(data.payment_submissions.map((row) => row.id), ['new'], 'receipts')
})
