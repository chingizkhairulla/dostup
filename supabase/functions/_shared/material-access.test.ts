import { filterBuyerMaterials } from './material-access.ts'

Deno.test('trial buyers see other materials locked, with nothing that opens', () => {
  const root = { product_id: 'product', content: 'text', file_url: 's3://file', cover_url: 's3://cover' }
  const materials = [
    { ...root, id: 'paid-folder', title: 'Paid folder' },
    { ...root, id: 'nested', title: 'Nested', parent_id: 'paid-folder', show_on_trial: true },
    { ...root, id: 'trial', title: 'Trial', show_on_trial: true },
  ]
  const trial = filterBuyerMaterials(materials, new Map([['product', 'trial']]))
  const paid = filterBuyerMaterials(materials, new Map([['product', 'full']]))
  const locked = trial.filter(row => (row as { trial_locked?: boolean }).trial_locked).map(row => row.id).join()
  if (trial.length !== materials.length || locked !== 'paid-folder,nested' || paid.length !== materials.length) {
    throw new Error('A trial lists every material and locks those not enabled for it (folders included)')
  }
  for (const row of trial) {
    const isLocked = (row as { trial_locked?: boolean }).trial_locked
    if (isLocked && (row.content !== null || row.file_url !== null || row.cover_url !== null)) {
      throw new Error('Locked material leaked its content')
    }
  }
  if (paid.some(row => (row as { trial_locked?: boolean }).trial_locked)) throw new Error('Paid access has no locks')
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
