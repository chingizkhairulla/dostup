import { json, optionsResponse } from '../_shared/http.ts'
import {
  createSellerProfile,
  displayNameFrom,
  ensureCreatorAccount,
  findOrCreateProfile,
  isDisplayNameTaken,
  issueAppSession,
  listProfiles,
  loadAccountForProfile,
  onboardingAuthUserId,
  parseProfileType,
  PROFILE_COLUMNS,
  resolveSessionProfileId,
  type ProfileRow,
  publicProfileList,
} from '../_shared/profiles.ts'
import { sellerAccountTypeFor } from '../_shared/sellerMode.ts'
import { serviceClient } from '../_shared/session.ts'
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
      .select('token, creator_name, profile_id, auth_user_id')
      .eq('token', token)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle()

    let authUserId: string | null = null

    if (session) {
      authUserId = onboardingAuthUserId(session)

      if (!authUserId) {
        const profileId = await resolveSessionProfileId(supabase, session)
        if (profileId) {
          const { data: current } = await supabase
            .from('profiles')
            .select(PROFILE_COLUMNS)
            .eq('id', profileId)
            .maybeSingle()

          const currentProfile = current as ProfileRow | null
          if (currentProfile?.auth_user_id) {
            authUserId = currentProfile.auth_user_id
          }
        }
      }
    }

    // JWT fallback: if session token didn't resolve authUserId, try Authorization header
    if (!authUserId) {
      const authHeader = req.headers.get('authorization') || ''
      const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
      if (jwt) {
        try {
          const { data: { user } } = await supabase.auth.getUser(jwt)
          if (user?.id) authUserId = user.id
        } catch {
          // JWT invalid
        }
      }
    }

    if (!authUserId) {
      return json({ success: false, error: 'Invalid session' }, 401)
    }

    const createType = parseProfileType(body.createType ?? body.create_type)
    const requestedId = typeof body.profileId === 'string'
      ? body.profileId.trim()
      : typeof body.profile_id === 'string'
        ? body.profile_id.trim()
        : ''

    let target: ProfileRow | null = null

    if (createType === 'creator' || createType === 'school' || createType === 'buyer') {
      const { data: userData } = await supabase.auth.admin.getUserById(authUserId!)
      const email = userData?.user?.email ?? ''
      const customName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 100) : ''
      let displayName = ''
      if (createType === 'creator' || createType === 'school') {
        if (customName.length < 2) {
          return json({ success: false, error: 'display_name_required' }, 400)
        }
        displayName = customName
      } else {
        displayName = customName.length >= 2 ? customName : ''
      }
      target = createType === 'buyer'
        ? await findOrCreateProfile(supabase, authUserId!, createType, displayName)
        : null
      if (createType !== 'buyer') {
        // Check display_name uniqueness for seller profiles
        const taken = await isDisplayNameTaken(supabase, displayName)
        if (taken) {
          return json({ success: false, error: 'name_taken', message: 'Это название уже используется. Выберите другое.' }, 409)
        }
        target = await createSellerProfile(supabase, authUserId!, createType, displayName)
      }
      if (!target) return json({ error: 'Failed to create profile' }, 500)
      // «Преподаватель» is a seller profile like «Курсы и коучинг»; its account carries the mode.
      const sellerType = sellerAccountTypeFor(createType, body.sellerMode)
      if (sellerType) {
        const account = await ensureCreatorAccount(supabase, {
          authUserId: authUserId!,
          email: email ? email.trim().toLowerCase() : '',
          displayName: target.display_name || displayName,
          profile: target,
          accountType: sellerType,
        })
        if (!account) return json({ error: 'Failed to create account' }, 500)
        if (account.is_blocked) {
          return json({ success: false, error: 'account_blocked' })
        }
      }
    } else if (requestedId) {
      const { data: requested } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', requestedId)
        .maybeSingle()
      target = (requested as ProfileRow | null) ?? null
      if (!target || target.auth_user_id !== authUserId) {
        return json({ success: false, error: 'Forbidden' }, 403)
      }
    } else {
      return json({ error: 'profileId or createType required' }, 400)
    }

    const account = await loadAccountForProfile(supabase, target.id)
    if (account?.is_blocked) {
      return json({ success: false, error: 'account_blocked' })
    }

    // Always issue a fresh session (handles stale/missing tokens from JWT fallback)
    const issued = await issueAppSession(supabase, { profile: target, account })
    if (!issued.ok) return issued.response

    const profiles = await listProfiles(supabase, authUserId!)
    return json({
      success: true,
      ...issued.session,
      profiles: await publicProfileList(supabase, profiles),
    })
  } catch (error) {
    console.error('switch-profile error:', error)
    return json({ error: 'Internal server error' }, 500)
  }
}, 'session')
