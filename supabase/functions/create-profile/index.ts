import { json, optionsResponse } from '../_shared/http.ts'
import {
  activateSessionProfile,
  displayNameFrom,
  ensureCreatorAccount,
  isDisplayNameTaken,
  listProfiles,
  normalizeEmail,
  parseProfileType,
  PROFILE_COLUMNS,
  touchProfile,
  type CreatorAccountRow,
  type ProfileRow,
  publicProfileList,
} from '../_shared/profiles.ts'
import { serviceClient } from '../_shared/session.ts'
import { sellerAccountTypeFor } from '../_shared/sellerMode.ts'
import { serve } from '../_shared/serve.ts'

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const token = typeof body.token === 'string' ? body.token.trim() : ''
    if (!token) return json({ success: false, error: 'Missing token' }, 401)

    const supabase = serviceClient()
    const { data: session } = await supabase
      .from('creator_sessions')
      .select('profile_id, auth_user_id')
      .eq('token', token)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle()

    if (!session) return json({ success: false, error: 'Invalid session' }, 401)

    const authUserId = session.auth_user_id
    if (!authUserId) {
      return json({ success: false, error: 'onboarding_required' }, 403)
    }
    if (session.profile_id) {
      return json({ success: false, error: 'profile_already_set' }, 409)
    }

    // The person's nickname: existing one, or a free suggestion from their email.
    if (body.action === 'suggest_nickname') {
      const { data: own } = await supabase
        .from('nicknames')
        .select('nickname')
        .eq('auth_user_id', authUserId)
        .maybeSingle()
      if (own) return json({ nickname: own.nickname, exists: true })
      const { data: userData } = await supabase.auth.admin.getUserById(authUserId)
      const { data: suggested } = await supabase.rpc('suggest_nickname', { p_email: userData?.user?.email ?? '' })
      return json({ nickname: suggested ?? '', exists: false })
    }

    const suppliedType = body.profileType ?? body.profile_type
    if (typeof suppliedType !== 'string' || !suppliedType.trim()) {
      return json({ error: 'profileType required' }, 400)
    }
    const profileType = parseProfileType(suppliedType)
    if (!profileType) return json({ error: 'profileType required' }, 400)

    const isSeller = profileType === 'creator' || profileType === 'school'
    const customName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 100) : ''
    // Sellers need a public name; a buyer may start without one.
    if (isSeller && customName.length < 2) return json({ error: 'displayName required' }, 400)

    // Only one buyer profile per identity (unique index); seller profiles may repeat.
    const existing = await listProfiles(supabase, authUserId)
    if (profileType === 'buyer' && existing.some((p) => p.type === 'buyer')) {
      return json({ success: false, error: 'profile_exists' }, 409)
    }

    if (isSeller && await isDisplayNameTaken(supabase, customName)) {
      return json({ success: false, error: 'name_taken', message: 'Это название уже используется. Выберите другое.' }, 409)
    }

    // First profile of a person: their chosen nickname (DB enforces format + uniqueness).
    // Upsert: the account may already hold one (given to every account by the migration).
    const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : ''
    if (nickname) {
      const { error: nickError } = await supabase
        .from('nicknames')
        .upsert({ auth_user_id: authUserId, nickname, updated_at: new Date().toISOString() }, { onConflict: 'auth_user_id' })
      if (nickError?.code === '23505') {
        return json({ success: false, error: 'nickname_taken' }, 409)
      }
      if (nickError?.code === '23514') return json({ success: false, error: 'nickname_invalid' }, 400)
      if (nickError) {
        console.error('create-profile nickname error:', nickError)
        return json({ error: 'Failed to save nickname' }, 500)
      }
    }

    const { data: userData } = await supabase.auth.admin.getUserById(authUserId)
    const email = normalizeEmail(userData?.user?.email) || ''

    const { data: created, error: insertError } = await supabase
      .from('profiles')
      .insert({
        auth_user_id: authUserId,
        type: profileType,
        // A buyer without a name starts with their nickname (DB trigger profiles_ensure_nickname).
        display_name: customName,
        last_used_at: new Date().toISOString(),
      })
      .select(PROFILE_COLUMNS)
      .single()

    if (insertError || !created) {
      console.error('create-profile insert error:', insertError)
      return json({ error: 'Failed to create profile' }, 500)
    }

    const profile = created as ProfileRow
    await touchProfile(supabase, profile.id)

    const displayName = profile.display_name || displayNameFrom(userData?.user ?? { email })

    let account: CreatorAccountRow | null = null
    // «Преподаватель» is a seller profile like «Курсы и коучинг»; its account carries the mode.
    const sellerType = sellerAccountTypeFor(profileType, body.sellerMode)
    if (sellerType) {
      account = await ensureCreatorAccount(supabase, {
        authUserId,
        email,
        displayName,
        profile,
        accountType: sellerType,
      })
      if (!account) return json({ error: 'Failed to create account' }, 500)
      if (account.is_blocked) {
        return json({ success: false, error: 'account_blocked' })
      }
    }

    const activated = await activateSessionProfile(supabase, token, profile, account)
    if (!activated.ok) return activated.response

    const profiles = await listProfiles(supabase, authUserId)
    return json({
      success: true,
      ...activated.session,
      profiles: await publicProfileList(supabase, profiles),
    })
  } catch (error) {
    console.error('create-profile error:', error)
    return json({ error: 'Internal server error' }, 500)
  }
}, 'session')
