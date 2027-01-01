import { accountLanguage, parseLanguage } from '../_shared/accountLanguage.ts'
import { json, optionsResponse } from '../_shared/http.ts'
import {
  ensureEmailUser,
  loginCodeEmailHtml,
  loginCodeEmailSubject,
  parseAdminUsers,
  pickEmailOtp,
  type AuthUser,
} from '../_shared/email-otp.ts'
import { normalizeEmail } from '../_shared/profiles.ts'
import type { Language } from '../_shared/pushText.ts'
import { serviceClient } from '../_shared/session.ts'
import { hasTransactionalEmail, sendTransactionalEmail } from '../_shared/transactional-email.ts'
import { getPublicKey, getServiceKey } from '../_shared/keys.ts'

async function authHeaders(key: string): Promise<Record<string, string>> {
  return {
    Authorization: `Bearer ${key}`,
    apikey: key,
    'Content-Type': 'application/json',
  }
}

async function findUserByEmail(email: string, serviceKey: string): Promise<AuthUser | null> {
  const url = Deno.env.get('SUPABASE_URL')!
  const headers = await authHeaders(serviceKey)
  for (const query of [`email=${encodeURIComponent(email)}`, `filter=${encodeURIComponent(email)}`]) {
    const res = await fetch(`${url}/auth/v1/admin/users?${query}`, { headers })
    if (!res.ok) continue
    const body = await res.json().catch(() => ({}))
    const user = parseAdminUsers(body, email)
    if (user) return user
  }
  return null
}

async function sendCodeViaResend(
  supabase: ReturnType<typeof serviceClient>,
  email: string,
  requested: { language: Language | null; chosen: boolean },
): Promise<boolean> {
  const { data, error } = await supabase.auth.admin.generateLink({
    type: 'magiclink',
    email,
  })
  if (error) {
    console.error('generateLink error:', error)
    return false
  }
  const otp = pickEmailOtp(data)
  if (!otp) {
    console.error('generateLink missing email_otp')
    return false
  }
  // Same rule as at sign-in: a language the person picked themselves, else the account's, else the device's.
  const saved = requested.chosen ? null : await accountLanguage(supabase, data.user?.id)
  const language = saved ?? requested.language ?? 'ru'
  return await sendTransactionalEmail({
    to: email,
    subject: loginCodeEmailSubject(otp, language),
    html: loginCodeEmailHtml(otp, language),
  })
}

async function sendCodeViaGoTrue(
  url: string,
  anonKey: string,
  email: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const otpRes = await fetch(`${url}/auth/v1/otp`, {
    method: 'POST',
    headers: await authHeaders(anonKey),
    body: JSON.stringify({ email, create_user: false }),
  })
  const otpBody = await otpRes.json().catch(() => ({})) as Record<string, unknown>
  if (!otpRes.ok) {
    const error = [otpBody.msg, otpBody.error_description, otpBody.error]
      .find((value) => typeof value === 'string' && value) as string | undefined
    return { ok: false, status: otpRes.status, error: error || 'Failed to send code' }
  }
  return { ok: true }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const email = normalizeEmail(typeof body.email === 'string' ? body.email : '')
    if (!email || !email.includes('@')) {
      return json({ error: 'Invalid email' }, 400)
    }

    const url = Deno.env.get('SUPABASE_URL')!
    const serviceKey = getServiceKey()
    const anonKey = getPublicKey()
    const supabase = serviceClient()

    try {
      await ensureEmailUser(supabase.auth.admin, email, () => findUserByEmail(email, serviceKey))
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Failed to prepare user' }, 400)
    }

    if (hasTransactionalEmail() && await sendCodeViaResend(supabase, email, {
      language: parseLanguage(body.language),
      chosen: body.languageChosen === true,
    })) {
      return json({ success: true })
    }

    const fallback = await sendCodeViaGoTrue(url, anonKey, email)
    if (!fallback.ok) {
      return json({ error: fallback.error }, fallback.status)
    }

    return json({ success: true })
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Failed to send code' }, 500)
  }
})
