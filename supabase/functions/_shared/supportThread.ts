import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { resolveCaller } from './session.ts'

export type SupportUser = {
  userType: 'creator' | 'teacher' | 'student'
  userRef: string
  displayName: string
}

export async function resolveSupportUser(supabase: SupabaseClient, body: Record<string, unknown>): Promise<SupportUser | null> {
  const caller = await resolveCaller(supabase, body)
  if (!caller) return null

  const { data: account, error } = await supabase
    .from('creator_accounts')
    .select('login, display_name')
    .eq(caller.kind === 'creator' ? 'id' : 'profile_id', caller.kind === 'creator' ? caller.accountId : caller.userId)
    .maybeSingle()
  if (error) throw error
  if (account) return { userType: 'creator', userRef: account.login, displayName: account.display_name || account.login }
  if (caller.kind === 'creator') return null

  return { userType: caller.role === 'teacher' ? 'teacher' : 'student', userRef: caller.userId, displayName: caller.name }
}

export async function findSupportThread(supabase: SupabaseClient, user: SupportUser) {
  const { data, error } = await supabase
    .from('support_threads')
    .select('*')
    .eq('user_type', user.userType)
    .eq('user_ref', user.userRef)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function openSupportThread(supabase: SupabaseClient, user: SupportUser) {
  const existing = await findSupportThread(supabase, user)
  if (existing) return existing
  const { data, error } = await supabase
    .from('support_threads')
    .upsert(
      { user_type: user.userType, user_ref: user.userRef, display_name: user.displayName },
      { onConflict: 'user_type,user_ref' },
    )
    .select()
    .single()
  if (error) throw error
  return data
}
