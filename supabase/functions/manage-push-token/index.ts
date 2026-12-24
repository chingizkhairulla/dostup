import { json, optionsResponse } from '../_shared/http.ts'
import { toLanguage } from '../_shared/pushText.ts'
import { resolveCreator, resolveUser, serviceClient } from '../_shared/session.ts'
import { serve } from '../_shared/serve.ts'

type Owner = {
  role: 'creator' | 'student' | 'teacher' | 'moderator'
  userId: string | null
  creatorAccountId: string | null
}

type Body = Record<string, unknown>
const str = (body: Body, key: string) => (typeof body[key] === 'string' ? (body[key] as string).trim() : '')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Whose device this is, from the caller's own session; null when the session is not valid. */
async function resolveOwner(supabase: ReturnType<typeof serviceClient>, body: Body): Promise<Owner | null> {
  const role = str(body, 'userRole') || 'student'

  if (role === 'moderator') {
    const token = str(body, 'creatorToken') || str(body, 'userId')
    if (!token) return null
    const { data } = await supabase
      .from('moderator_sessions')
      .select('id')
      .eq('token', token)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle()
    return data ? { role: 'moderator', userId: null, creatorAccountId: null } : null
  }

  if (role === 'creator') {
    const creator = await resolveCreator(supabase, str(body, 'creatorToken'), str(body, 'creatorName'))
    return creator ? { role: 'creator', userId: null, creatorAccountId: creator.accountId } : null
  }

  // Buyers and teachers: the profile behind the session is the one pushes are addressed to.
  const user = await resolveUser(supabase, str(body, 'sessionToken'))
  if (user) {
    const asTeacher = user.role === 'teacher' || role === 'teacher'
    return { role: asTeacher ? 'teacher' : 'student', userId: user.userId, creatorAccountId: null }
  }

  // Older logins without a profile session (teachers signed in by name) are still identified by
  // their simple_users id, as booking reminders address them that way.
  const legacyId = str(body, 'userId')
  if (!UUID.test(legacyId)) return null
  const { data } = await supabase.from('simple_users').select('id').eq('id', legacyId).maybeSingle()
  return data ? { role: role === 'teacher' ? 'teacher' : 'student', userId: legacyId, creatorAccountId: null } : null
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const body = (await req.json()) as Body
    const action = str(body, 'action')
    const fcmToken = str(body, 'fcmToken')
    const supabase = serviceClient()

    if (action === 'unregister') {
      // Only this device stops getting pushes; other people and other devices are untouched.
      // The device token is the proof: only that device has it. It also works after the session
      // has already ended (sign-out clears it).
      if (!fcmToken) return json({ success: true })
      const { error } = await supabase.from('push_tokens').delete().eq('fcm_token', fcmToken)
      if (error) {
        console.error('Error unregistering push token:', error)
        return json({ error: 'Failed to unregister token' }, 500)
      }
      return json({ success: true })
    }

    if (action === 'register') {
      if (!fcmToken) return json({ error: 'Missing fcmToken' }, 400)
      const owner = await resolveOwner(supabase, body)
      if (!owner) return json({ error: 'Unauthorized' }, 401)

      // One row per device: whoever used it before no longer gets its pushes.
      await supabase.from('push_tokens').delete().eq('fcm_token', fcmToken)
      const { error } = await supabase.from('push_tokens').insert({
        user_id: owner.userId,
        creator_account_id: owner.creatorAccountId,
        user_role: owner.role,
        fcm_token: fcmToken,
        device_info: str(body, 'deviceInfo').slice(0, 200) || null,
        language: toLanguage(body.language),
        updated_at: new Date().toISOString(),
      })
      if (error) {
        console.error('Error registering push token:', error)
        return json({ error: 'Failed to register token' }, 500)
      }
      return json({ success: true })
    }

    return json({ error: 'Invalid action' }, 400)
  } catch (error) {
    console.error('Error managing push token:', error)
    return json({ error: 'Internal server error' }, 500)
  }
})
