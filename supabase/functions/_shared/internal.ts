import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isServiceRequest } from './keys.ts'
import { serviceClient } from './session.ts'

export async function isInternalRequest(req: Request, supabase?: SupabaseClient): Promise<boolean> {
  if (isServiceRequest(req)) return true

  const secret = req.headers.get('x-internal-secret')
  if (!secret) return false

  const client = supabase ?? serviceClient()
  const { data, error } = await client
    .from('app_settings')
    .select('value')
    .eq('key', 'internal_secret')
    .maybeSingle()
  if (error) {
    console.error('internal secret lookup failed', error)
    return false
  }
  return data?.value === secret
}
