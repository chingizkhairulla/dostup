import {
  alreadyRegisteredMessage,
  ensureEmailUser,
  loginCodeEmailHtml,
  parseAdminUsers,
  pickEmailOtp,
} from './email-otp.ts'

Deno.test('detects already-registered auth errors', () => {
  const messages = [
    'A user with this email address has already been registered',
    'User already registered',
    'email already exists',
    'User already exists',
  ]
  for (const message of messages) {
    if (!alreadyRegisteredMessage(message)) {
      throw new Error(`should match: ${message}`)
    }
  }
  if (alreadyRegisteredMessage('Invalid email')) {
    throw new Error('must not match unrelated errors')
  }
})

Deno.test('parses admin user list, nested user, and bare user objects', () => {
  const email = 'anna@example.com'
  const listed = parseAdminUsers({
    users: [
      { id: '1', email: 'other@example.com' },
      { id: '2', email: 'Anna@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' },
    ],
  }, email)
  if (listed?.id !== '2') throw new Error('should find the matching listed user')

  const nested = parseAdminUsers({
    user: { id: '3', email },
  }, email)
  if (nested?.id !== '3') throw new Error('should parse nested user')

  const bare = parseAdminUsers({
    id: '4',
    email,
    email_confirmed_at: null,
  }, email)
  if (bare?.id !== '4') throw new Error('should parse a bare user object')

  const missing = parseAdminUsers({ users: [{ id: '5', email: 'other@example.com' }] }, email)
  if (missing) throw new Error('must not return a different email')
})

Deno.test('picks a 6-digit OTP from generateLink payloads', () => {
  if (pickEmailOtp({ properties: { email_otp: '123456' } }) !== '123456') {
    throw new Error('properties.email_otp')
  }
  if (pickEmailOtp({ email_otp: '654321' }) !== '654321') {
    throw new Error('top-level email_otp')
  }
  if (pickEmailOtp({ properties: { email_otp: '12' } })) {
    throw new Error('short codes are invalid')
  }
  if (pickEmailOtp({ properties: { action_link: 'https://example.com' } })) {
    throw new Error('links are not codes')
  }
})

Deno.test('login email contains the code and no confirmation link', () => {
  const html = loginCodeEmailHtml('424242', 'ru')
  if (!html.includes('424242')) throw new Error('missing code')
  if (/confirmationurl|\/auth\/v1\/verify|token_hash/i.test(html)) {
    throw new Error('must not include a magic link that email apps can prefetch')
  }
})

Deno.test('returning email still yields a 6-digit code after already-registered lookup', () => {
  const email = 'same@example.com'
  const firstCreate = parseAdminUsers({ users: [] }, email)
  if (firstCreate) throw new Error('new email should not be found yet')

  if (!alreadyRegisteredMessage('A user with this email address has already been registered')) {
    throw new Error('second send must continue after already-registered')
  }

  const returning = parseAdminUsers({
    users: [{ id: 'user-1', email, email_confirmed_at: '2026-08-29T00:00:00Z' }],
  }, email)
  if (returning?.id !== 'user-1') throw new Error('existing user must be found on repeat login')

  const otp = pickEmailOtp({
    properties: { email_otp: '998877', action_link: 'https://example.com/auth/v1/verify?token=abc' },
  })
  if (otp !== '998877') throw new Error('repeat login must use the 6-digit OTP, not the link')
})

function fakeAdmin(createError: string | null = null) {
  const calls: Array<{ method: string; attributes: Record<string, unknown> }> = []
  return {
    calls,
    createUser(attributes: { email: string }) {
      calls.push({ method: 'create', attributes })
      return Promise.resolve({ error: createError ? { message: createError } : null })
    },
    updateUserById(id: string, attributes: { password: string }) {
      calls.push({ method: 'update', attributes: { id, ...attributes } })
      return Promise.resolve({ error: null })
    },
  }
}

Deno.test('requesting a code does not confirm a new email', async () => {
  const admin = fakeAdmin()
  await ensureEmailUser(admin, 'anna@example.com', () => Promise.resolve(null))
  if (admin.calls.length !== 1 || admin.calls[0].method !== 'create') throw new Error('should create the user')
  if ('email_confirm' in admin.calls[0].attributes) throw new Error('must stay unconfirmed until the code is entered')
})

Deno.test('a password set before the email was confirmed is replaced', async () => {
  const admin = fakeAdmin()
  await ensureEmailUser(admin, 'anna@example.com', () =>
    Promise.resolve({ id: 'user-1', email: 'anna@example.com', email_confirmed_at: null }))
  const attributes = admin.calls[0]?.attributes
  if (admin.calls.length !== 1 || attributes.id !== 'user-1' || !attributes.password) {
    throw new Error('should replace the password')
  }
  if ('email_confirm' in attributes) throw new Error('must not confirm the email')
})

Deno.test('a confirmed user is left unchanged', async () => {
  const admin = fakeAdmin()
  await ensureEmailUser(admin, 'anna@example.com', () =>
    Promise.resolve({ id: 'user-1', email_confirmed_at: '2026-01-01T00:00:00Z' }))
  if (admin.calls.length) throw new Error('must not touch a confirmed user')
})

Deno.test('a user created in parallel is checked again', async () => {
  const admin = fakeAdmin('User already registered')
  const lookups = [null, { id: 'user-1', email_confirmed_at: null }]
  await ensureEmailUser(admin, 'anna@example.com', () => Promise.resolve(lookups.shift() ?? null))
  if (admin.calls.map((call) => call.method).join() !== 'create,update') {
    throw new Error('should replace the password of the found user')
  }
})

Deno.test('a failed lookup stops the code from being sent', async () => {
  const admin = fakeAdmin('User already registered')
  let failed = false
  await ensureEmailUser(admin, 'anna@example.com', () => Promise.resolve(null)).catch(() => {
    failed = true
  })
  if (!failed) throw new Error('should fail')
})
