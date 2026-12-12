import { filterBuyerMaterials } from './material-access.ts'

Deno.test('trial buyers see only materials enabled for trial within accessible folders', () => {
  const root = { product_id: 'product' }
  const materials = [
    { ...root, id: 'paid-folder', title: 'Paid folder' },
    { ...root, id: 'nested', title: 'Nested', parent_id: 'paid-folder', show_on_trial: true },
    { ...root, id: 'trial', title: 'Trial', show_on_trial: true },
  ]
  const trial = filterBuyerMaterials(materials, new Map([['product', 'trial']]))
  const paid = filterBuyerMaterials(materials, new Map([['product', 'full']]))
  if (trial.map(row => row.id).join() !== 'trial' || paid.length !== materials.length) {
    throw new Error('Purchase level must apply to both materials and their folders')
  }
})

Deno.test('scheduled folders withhold descendant text and URLs until release', () => {
  const release = '2099-01-02T03:04:00Z'
  const root = { product_id: 'product', show_on_trial: true, available_at: null, content: null, file_url: null }
  const materials = filterBuyerMaterials([
    { ...root, id: 'folder', title: 'Folder', available_at: release },
    { ...root, id: 'text', title: '', parent_id: 'folder', content: 'Hidden text', file_url: 'secret' },
  ], new Map([['product', 'full']]))
  const text = materials[1]
  if (text.available_at !== release || text.content !== null || text.file_url !== null) {
    throw new Error('Scheduled descendant content leaked before release')
  }
})
