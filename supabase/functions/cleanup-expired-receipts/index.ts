import { json, optionsResponse } from '../_shared/http.ts'
import { isInternalRequest } from '../_shared/internal.ts'
import { serviceClient } from '../_shared/session.ts'

const BATCH = 100

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (!(await isInternalRequest(req))) return json({ error: 'Unauthorized' }, 401)

  try {
    const supabase = serviceClient()
    const { data, error } = await supabase.rpc('expired_payment_receipts')
    if (error) throw error
    const paths = (data ?? []) as string[]

    for (let start = 0; start < paths.length; start += BATCH) {
      const { error: removeError } = await supabase.storage
        .from('payment-receipts')
        .remove(paths.slice(start, start + BATCH))
      if (removeError) throw removeError
    }

    const yearAgo = new Date()
    yearAgo.setFullYear(yearAgo.getFullYear() - 1)
    const { data: removed, error: deleteError } = await supabase
      .from('payment_submissions')
      .delete()
      .lt('created_at', yearAgo.toISOString())
      .select('id')
    if (deleteError) throw deleteError

    return json({ files: paths.length, receipts: removed?.length ?? 0 })
  } catch (error) {
    console.error('cleanup-expired-receipts error', error)
    return json({ error: 'Internal error' }, 500)
  }
})
