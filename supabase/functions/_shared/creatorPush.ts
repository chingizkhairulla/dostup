import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

/**
 * Narrows a push_tokens query to one person's devices. A seller is addressed by account
 * (creator_account_id), everyone else by user_id. Returns null when there is nobody to address:
 * a seller push without an account used to reach every seller, so it is not sent at all.
 */
// deno-lint-ignore no-explicit-any
export function addressTokens(query: any, userId: string | null, userRole: string): any | null {
  if (userRole === 'creator') return userId ? query.eq('creator_account_id', userId) : null
  return userId ? query.eq('user_id', userId) : query
}

/** The account of the seller who owns the product. */
export async function creatorAccountForProduct(supabase: SupabaseClient, productId: string | null | undefined): Promise<string | null> {
  if (!productId) return null
  const { data } = await supabase.from('products').select('creator_account_id').eq('id', productId).maybeSingle()
  return (data?.creator_account_id as string | null) ?? null
}

/** The account of the seller who owns the schedule's product. */
export async function creatorAccountForSchedule(supabase: SupabaseClient, scheduleId: string | null | undefined): Promise<string | null> {
  if (!scheduleId) return null
  const { data } = await supabase.from('schedules').select('product_id').eq('id', scheduleId).maybeSingle()
  return creatorAccountForProduct(supabase, data?.product_id as string | undefined)
}
