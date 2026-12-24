import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getServiceKey } from '../_shared/keys.ts'
import { forgetLoginAttempt, startLoginAttempt } from '../_shared/loginAttempts.ts'
import { serve } from '../_shared/serve.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const { login, password } = await req.json()
    if (typeof login !== 'string' || typeof password !== 'string' || password.length > 500) {
      return new Response(JSON.stringify({ success: false, error: 'Bad input' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    const expectedLogin = 'moderator'
    const expectedPassword = Deno.env.get('MODERATOR_PASSWORD') ?? ''
    if (!expectedPassword) {
      return new Response(JSON.stringify({ success: false, error: 'Moderator not configured' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    if (!constantTimeCompare(login.trim().toLowerCase(), expectedLogin)) {
      return new Response(JSON.stringify({ success: false, error: 'Invalid credentials' }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, getServiceKey())
    const attempt = await startLoginAttempt(supabase, req, 'panel:moderator')
    if (!attempt || !constantTimeCompare(password, expectedPassword)) {
      return new Response(JSON.stringify({ success: false, error: 'Invalid credentials' }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    await forgetLoginAttempt(supabase, attempt)
    const token = crypto.randomUUID()
    const { error } = await supabase.from('moderator_sessions').insert({ token })
    if (error) {
      return new Response(JSON.stringify({ success: false, error: 'Session error' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    return new Response(JSON.stringify({ success: true, token }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  } catch (e) {
    return new Response(JSON.stringify({ success: false, error: String(e) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
}, 'moderator')