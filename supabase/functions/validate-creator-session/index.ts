import { checkSignals } from '../_shared/moderation.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  issueAppSession,
  issueOnboardingSession,
  listProfiles,
  loadAccountForProfile,
  onboardingAuthUserId,
  pickUsableProfile,
  PROFILE_COLUMNS,
  publicProfiles,
  resolveSessionProfileId,
  type ProfileRow,
} from '../_shared/profiles.ts'
import { getServiceKey } from '../_shared/keys.ts'
import { serve, wantsCookie } from '../_shared/serve.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body = await req.json()
    const { token, moderatorToken, action } = body

    if (!token && action !== 'logout') {
      return new Response(
        JSON.stringify({ valid: false }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      getServiceKey(),
    )

    if (action === 'logout') {
      if (token) await supabase.from('creator_sessions').delete().eq('token', token)
      if (moderatorToken) await supabase.from('moderator_sessions').delete().eq('token', moderatorToken)
      return new Response(
        JSON.stringify({ ok: true, ...(token && { token: '' }), ...(moderatorToken && { moderatorToken: '' }) }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    if (!(await checkSignals(supabase, req, body))) return new Response(JSON.stringify({ valid: false }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

    const { data: session, error } = await supabase
      .from('creator_sessions')
      .select('*')
      .eq('token', token)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle()

    const profileId = session && !onboardingAuthUserId(session)
      ? await resolveSessionProfileId(supabase, session)
      : null
    const account = profileId ? await loadAccountForProfile(supabase, profileId) : null

    // --- JWT fallback: if token not in DB, try Authorization header ---
    if (error || !session || account?.is_blocked) {
      const authHeader = req.headers.get('authorization') || ''
      const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
      let authUserId: string | null = null
      if (jwt) {
        try {
          const { data: { user } } = await supabase.auth.getUser(jwt)
          if (user?.id) authUserId = user.id
        } catch { /* JWT invalid */ }
      }
      if (!authUserId) {
        return new Response(
          JSON.stringify({ valid: false }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        )
      }
      // Re-establish session for user via JWT
      const { data: userData } = await supabase.auth.admin.getUserById(authUserId)
      const email: string | null = userData?.user?.email?.trim().toLowerCase() ?? null
      const allProfiles = await listProfiles(supabase, authUserId)
      if (allProfiles.length === 0) {
        // Identity without profiles: resume the role picker.
        const onboarding = await issueOnboardingSession(supabase, authUserId)
        return new Response(
          JSON.stringify(onboarding.ok
            ? {
                valid: true,
                needsOnboarding: true,
                creatorName: onboarding.creatorName,
                profiles: [],
                newToken: onboarding.token,
              }
            : { valid: false }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        )
      }
      // Same rule as login: reopen the most recently used profile.
      const picked = await pickUsableProfile(supabase, {
        authUserId,
        email: email ?? '',
        profiles: allProfiles,
      })
      const issued = picked ? await issueAppSession(supabase, picked) : null
      if (!picked || !issued?.ok) {
        return new Response(
          JSON.stringify({ valid: false }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        )
      }
      const { profile, account } = picked

      return new Response(
        JSON.stringify({
          valid: true,
          profileId: profile.id,
          profileType: profile.type,
          displayName: profile.display_name ?? '',
          handle: profile.handle ?? null,
          email,
          creatorName: issued.session.creatorName,
          accountType: account?.account_type ?? null,
          createdAt: profile.created_at,
          profiles: publicProfiles(allProfiles),
          newToken: issued.session.token,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    const renewed = wantsCookie(req) ? { newToken: session.token } : {}
    if (onboardingAuthUserId(session)) {
      return new Response(
        JSON.stringify({
          valid: true,
          needsOnboarding: true,
          creatorName: session.creator_name,
          profiles: [],
          ...renewed,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    let profile: ProfileRow | null = null
    if (profileId) {
      const { data } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', profileId)
        .maybeSingle()
      profile = (data as ProfileRow | null) ?? null
    }

    const profiles = profile?.auth_user_id
      ? publicProfiles(await listProfiles(supabase, profile.auth_user_id))
      : profile
        ? publicProfiles([profile])
        : []

    let email: string | null = null
    if (profile?.auth_user_id) {
      const { data: userData } = await supabase.auth.admin.getUserById(profile.auth_user_id)
      email = userData?.user?.email?.trim().toLowerCase() ?? null
    }

    return new Response(
      JSON.stringify({
        valid: true,
        profileId: profile?.id ?? null,
        profileType: profile?.type ?? null,
        displayName: profile?.display_name ?? session.creator_name,
        handle: profile?.handle ?? null,
        email,
        creatorName: session.creator_name,
        accountType: account?.account_type ?? null,
        createdAt: profile?.created_at ?? session.created_at,
        profiles,
        ...renewed,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  } catch (error) {
    console.error('Error validating session:', error)
    return new Response(
      JSON.stringify({ valid: false }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  }
}, 'session')
