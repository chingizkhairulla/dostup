import { accountLanguage, parseLanguage } from '../_shared/accountLanguage.ts'
import { json, optionsResponse } from '../_shared/http.ts'
import { resolveSessionProfileId } from '../_shared/profiles.ts'
import { serve } from '../_shared/serve.ts'
import { serviceClient } from '../_shared/session.ts'

/**
 * Brings a device and its account to one language. `chosen` means the person picked this language
 * themselves, so it is saved; otherwise the account's language wins, and the device's language is
 * saved only when the account has none.
 */
serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const token = typeof body.token === 'string' ? body.token.trim() : ''
    const language = parseLanguage(body.language)
    if (!token) return json({ error: 'Unauthorized' }, 401)
    if (!language) return json({ error: 'Invalid language' }, 400)

    const supabase = serviceClient()
    const { data: session } = await supabase
      .from('creator_sessions')
      .select('token, creator_name, profile_id, auth_user_id')
      .eq('token', token)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle()
    if (!session) return json({ error: 'Unauthorized' }, 401)

    let authUserId = session.auth_user_id as string | null
    if (!authUserId) {
      const profileId = await resolveSessionProfileId(supabase, session)
      if (profileId) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('auth_user_id')
          .eq('id', profileId)
          .maybeSingle()
        authUserId = profile?.auth_user_id ?? null
      }
    }
    // Old logins without an identity have nowhere to keep it: the device's language stays.
    if (!authUserId) return json({ language })

    const { error } = await supabase
      .from('account_languages')
      .upsert(
        { auth_user_id: authUserId, language, updated_at: new Date().toISOString() },
        { onConflict: 'auth_user_id', ignoreDuplicates: body.chosen !== true },
      )
    if (error) {
      console.error('account-language save error:', error)
      return json({ error: 'Failed to save language' }, 500)
    }
    return json({ language: (await accountLanguage(supabase, authUserId)) ?? language })
  } catch (error) {
    console.error('account-language error:', error)
    return json({ error: 'Internal server error' }, 500)
  }
})
