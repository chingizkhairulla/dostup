import { json, optionsResponse } from '../_shared/http.ts'
import { assertCanManageProduct, resolveCaller, serviceClient } from '../_shared/session.ts'
import { extractProductId } from '../_shared/s3.ts'
import { buyerCanOpenMaterial } from '../_shared/material-access.ts'
import { serve } from '../_shared/serve.ts'

serve(async req => {
  if (req.method === 'OPTIONS') return optionsResponse()
  try {
    const body = await req.json()
    if (typeof body.materialId !== 'string') return json({ error: 'Missing materialId' }, 400)
    const supabase = serviceClient()
    const caller = await resolveCaller(supabase, body)
    if (!caller) return json({ error: 'Access denied' }, 403)
    const { data: material } = await supabase.from('materials').select('*').eq('id', body.materialId).is('deleted_at', null).maybeSingle()
    if (!material) return json({ error: 'Material not found' }, 404)
    const allowed = await assertCanManageProduct(supabase, caller, material.product_id) ||
      (caller.kind === 'user' && await buyerCanOpenMaterial(supabase, caller.userId, material, body.download === true))
    if (!allowed) return json({ error: 'Access denied' }, 403)
    const file = material.file_url as string | null
    const path = file?.startsWith('http') ? file.split('/materials/')[1] : file
    if (!path || path.startsWith('s3://')) return json({ error: 'No storage path available' }, 400)
    if (extractProductId(path) !== material.product_id) return json({ error: 'Access denied' }, 403)
    const { data, error } = await supabase.storage.from('materials').createSignedUrl(path, 300)
    if (error || !data) return json({ error: 'Failed to generate access URL' }, 500)
    return json({ url: data.signedUrl })
  } catch (error) {
    console.error('get-material-url:', error)
    return json({ error: 'Internal server error' }, 500)
  }
})
