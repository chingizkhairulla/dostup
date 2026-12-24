import { json, optionsResponse } from '../_shared/http.ts'
import { assertCanManageProduct, resolveCaller, serviceClient } from '../_shared/session.ts'
import { extractProductId } from '../_shared/s3.ts'
import { buyerCanOpenMaterial, materialForStoragePath } from '../_shared/material-access.ts'
import { serveFiles } from '../_shared/serve.ts'

serveFiles(async req => {
  if (req.method === 'OPTIONS') return optionsResponse()
  try {
    const params = new URL(req.url).searchParams
    const path = params.get('path')
    const download = params.get('download')
    if (!path) return json({ error: 'Missing path' }, 400)
    const supabase = serviceClient()
    const caller = await resolveCaller(supabase, Object.fromEntries(params))
    if (!caller) return json({ error: 'Access denied' }, 403)
    const productId = path.startsWith('s3://') ? null : extractProductId(path)
    const material = productId ? await materialForStoragePath(supabase, path, productId) : null
    if (!material) return json({ error: 'Material not found' }, 404)
    const allowed = await assertCanManageProduct(supabase, caller, material.product_id) ||
      (caller.kind === 'user' && await buyerCanOpenMaterial(supabase, caller.userId, material, !!download))
    if (!allowed) return json({ error: 'Access denied' }, 403)
    const { data, error } = await supabase.storage.from('materials').createSignedUrl(path, 300, { download: download || false })
    if (error || !data) return json({ error: 'Failed to generate URL' }, 500)
    return new Response(null, { status: 302, headers: {
      Location: data.signedUrl, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    } })
  } catch (error) {
    console.error('storage-redirect:', error)
    return json({ error: 'Internal server error' }, 500)
  }
})
