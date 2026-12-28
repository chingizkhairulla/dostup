import { checkSignals } from '../_shared/moderation.ts'
import { getServiceKey } from '../_shared/keys.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { forgetLoginAttempt, startLoginAttempt } from '../_shared/loginAttempts.ts'
import { verifyPassword } from '../_shared/password.ts'
import { escapeIlike, issueAppSession, listProfiles, profileForAccount, publicProfiles, type CreatorAccountRow } from '../_shared/profiles.ts'
import { serve } from '../_shared/serve.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
}

const GENERIC_ERROR = 'Invalid credentials'

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const fail = () => new Response(
    JSON.stringify({ success: false, error: GENERIC_ERROR }),
    { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
  )

  try {
    const body = await req.json()
    const { password, creatorName } = body

    if (!password || !creatorName) {
      return fail()
    }

    if (typeof password !== 'string' || password.length > 200) {
      return fail()
    }

    if (typeof creatorName !== 'string' || creatorName.length > 200 || creatorName.trim().length < 2) {
      return fail()
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      getServiceKey()
    )

    if (!(await checkSignals(supabase, req, body))) return fail()

    const trimmedName = creatorName.trim()
    const attempt = await startLoginAttempt(supabase, req, trimmedName.toLowerCase())
    if (!attempt) return fail()

    const { data: account } = await supabase
      .from('creator_accounts')
      .select('*')
      .ilike('login', escapeIlike(trimmedName))
      .maybeSingle()

    let isValid = false
    let accountType: 'course_creator' | 'online_school' = 'course_creator'
    let resolvedName = trimmedName

    if (account) {
      if ((account as { is_blocked?: boolean }).is_blocked) {
        return new Response(
          JSON.stringify({ success: false, error: 'Account blocked' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      isValid = typeof account.password_hash === 'string' &&
        await verifyPassword(password, account.password_hash)
      accountType = account.account_type as 'course_creator' | 'online_school'
      resolvedName = account.login
    }

    if (!isValid) return fail()
    await forgetLoginAttempt(supabase, attempt)

    let profile = null
    if (account) {
      profile = await profileForAccount(supabase, account as CreatorAccountRow)
    }

    if (profile) {
      const issued = await issueAppSession(supabase, {
        profile,
        account: (account as CreatorAccountRow | null) ?? null,
      })
      if (!issued.ok) return issued.response
      const profiles = profile.auth_user_id
        ? publicProfiles(await listProfiles(supabase, profile.auth_user_id))
        : publicProfiles([profile])
      await checkSignals(supabase, req, body, issued.session.token)
      return new Response(
        JSON.stringify({ success: true, ...issued.session, profiles }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const sessionToken = crypto.randomUUID()
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

    await supabase
      .from('creator_sessions')
      .delete()
      .eq('creator_name', resolvedName)
      .lt('expires_at', new Date().toISOString())

    const { error: insertError } = await supabase
      .from('creator_sessions')
      .insert({
        token: sessionToken,
        creator_name: resolvedName,
        expires_at: expiresAt.toISOString()
      })

    if (insertError) {
      console.error('Error creating session:', insertError)
      return new Response(
        JSON.stringify({ error: 'Failed to create session' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    await checkSignals(supabase, req, body, sessionToken)
    return new Response(
      JSON.stringify({
        success: true,
        token: sessionToken,
        creatorName: resolvedName,
        accountType,
        profileType: accountType === 'online_school' ? 'school' : 'creator',
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('Error verifying creator password:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
}, 'session')
