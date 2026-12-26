import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 5

function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return (forwarded || req.headers.get('x-real-ip')?.trim() || 'unknown').slice(0, 64)
}

export async function startLoginAttempt(
  supabase: SupabaseClient,
  req: Request,
  identifier: string,
): Promise<string | null> {
  const id = crypto.randomUUID()
  const { error: insertError } = await supabase.from('auth_attempts').insert({ id, identifier, ip: clientIp(req) })
  if (insertError) {
    console.error('Cannot record login attempt:', insertError)
    return null
  }
  const { count, error } = await supabase
    .from('auth_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('identifier', identifier)
    .gte('created_at', new Date(Date.now() - WINDOW_MS).toISOString())
  if (!error && count !== null && count <= MAX_FAILURES) return id
  await forgetLoginAttempt(supabase, id)
  return null
}

export async function forgetLoginAttempt(supabase: SupabaseClient, id: string): Promise<void> {
  await supabase.from('auth_attempts').delete().eq('id', id)
}
