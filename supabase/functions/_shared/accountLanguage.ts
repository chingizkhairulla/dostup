import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { LANGUAGES, type Language } from './pushText.ts'

export function parseLanguage(value: unknown): Language | null {
  return LANGUAGES.find((language) => language === value) ?? null
}

/** The language saved in the account; null when nothing is saved yet. */
export async function accountLanguage(
  supabase: SupabaseClient,
  authUserId: string | null | undefined,
): Promise<Language | null> {
  if (!authUserId) return null
  const { data, error } = await supabase
    .from('account_languages')
    .select('language')
    .eq('auth_user_id', authUserId)
    .maybeSingle()
  if (error) console.error('account language error:', error)
  return parseLanguage(data?.language)
}
