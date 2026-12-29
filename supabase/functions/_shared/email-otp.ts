import type { Language } from './pushText.ts'

export type AuthUser = {
  id: string
  email?: string | null
  email_confirmed_at?: string | null
}

export function alreadyRegisteredMessage(message: string | null | undefined): boolean {
  const text = (message || '').toLowerCase()
  return (
    text.includes('already been registered') ||
    text.includes('already registered') ||
    text.includes('already exists') ||
    text.includes('user already')
  )
}

function emailMatches(userEmail: string | null | undefined, email: string): boolean {
  return (userEmail || '').toLowerCase() === email
}

function asAuthUser(value: unknown, email: string): AuthUser | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  if (typeof row.id !== 'string' || !row.id) return null
  const userEmail = typeof row.email === 'string' ? row.email : null
  if (userEmail && !emailMatches(userEmail, email)) return null
  return {
    id: row.id,
    email: userEmail,
    email_confirmed_at: typeof row.email_confirmed_at === 'string' ? row.email_confirmed_at : null,
  }
}

export function parseAdminUsers(body: unknown, email: string): AuthUser | null {
  if (!body || typeof body !== 'object') return null
  const rec = body as Record<string, unknown>

  if (Array.isArray(rec.users)) {
    for (const row of rec.users) {
      const user = asAuthUser(row, email)
      if (user && emailMatches(user.email, email)) return user
    }
  }

  const nested = asAuthUser(rec.user, email)
  if (nested) return nested

  return asAuthUser(rec, email)
}

type AdminResult = PromiseLike<{ error: { message: string } | null }>

type UserAdmin = {
  createUser(attributes: { email: string }): AdminResult
  updateUserById(id: string, attributes: { password: string }): AdminResult
}

export async function ensureEmailUser(
  admin: UserAdmin,
  email: string,
  findUser: () => Promise<AuthUser | null>,
): Promise<void> {
  let user = await findUser()
  if (!user) {
    const { error } = await admin.createUser({ email })
    if (!error) return
    if (!alreadyRegisteredMessage(error.message)) throw new Error(error.message)
    user = await findUser()
    if (!user) throw new Error('User lookup failed')
  }

  if (!user.email_confirmed_at) {
    const { error } = await admin.updateUserById(user.id, {
      password: `${crypto.randomUUID()}Aa1!`,
    })
    if (error) throw new Error(error.message)
  }
}

export function pickEmailOtp(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const rec = data as Record<string, unknown>
  const props = rec.properties && typeof rec.properties === 'object'
    ? rec.properties as Record<string, unknown>
    : rec
  const otp = props.email_otp ?? props.emailOtp
  if (typeof otp !== 'string') return null
  const trimmed = otp.trim()
  return /^\d{6}$/.test(trimmed) ? trimmed : null
}

const LOGIN_CODE_EMAIL: Record<Language, { subject: string; intro: string; note: string }> = {
  ru: {
    subject: 'код входа',
    intro: 'Ваш код для входа:',
    note: 'Код действует несколько минут. Если вы не запрашивали вход, просто игнорируйте письмо.',
  },
  kk: {
    subject: 'кіру коды',
    intro: 'Кіру кодыңыз:',
    note: 'Код бірнеше минут жарамды. Кіруді сұрамаған болсаңыз, хатты елемеңіз.',
  },
  en: {
    subject: 'sign-in code',
    intro: 'Your sign-in code:',
    note: 'The code is valid for a few minutes. If you did not ask to sign in, just ignore this email.',
  },
}

export function loginCodeEmailSubject(otp: string, language: Language): string {
  return `${otp} — ${LOGIN_CODE_EMAIL[language].subject}`
}

export function loginCodeEmailHtml(otp: string, language: Language): string {
  const { intro, note } = LOGIN_CODE_EMAIL[language]
  return [
    `<p>${intro}</p>`,
    `<p style="font-size:28px;letter-spacing:8px;font-weight:700">${otp}</p>`,
    `<p>${note}</p>`,
  ].join('')
}
