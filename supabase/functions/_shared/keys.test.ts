import { getPublicKey, getServiceKey, isServiceRequest } from './keys.ts'

const names = [
  'SUPABASE_SECRET_KEYS',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_PUBLISHABLE_KEYS',
  'SUPABASE_ANON_KEY',
]

function setEnv(values: Record<string, string>) {
  for (const name of names) Deno.env.delete(name)
  for (const [name, value] of Object.entries(values)) Deno.env.set(name, value)
}

function assertEquals(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`Expected ${expected}, got ${actual}`)
}

function request(headers: Record<string, string>) {
  return new Request('http://localhost', { headers })
}

Deno.test('uses new keys when they exist', () => {
  setEnv({
    SUPABASE_SECRET_KEYS: '{"other":"secret-other","default":"secret-new"}',
    SUPABASE_SERVICE_ROLE_KEY: 'service-old',
    SUPABASE_PUBLISHABLE_KEYS: '{"web":"public-new"}',
    SUPABASE_ANON_KEY: 'anon-old',
  })
  assertEquals(getServiceKey(), 'secret-new')
  assertEquals(getPublicKey(), 'public-new')
})

Deno.test('falls back to legacy keys', () => {
  for (const value of ['', '{}', 'null', 'broken']) {
    setEnv({
      SUPABASE_SECRET_KEYS: value,
      SUPABASE_SERVICE_ROLE_KEY: 'service-old',
      SUPABASE_ANON_KEY: 'anon-old',
    })
    assertEquals(getServiceKey(), 'service-old')
    assertEquals(getPublicKey(), 'anon-old')
  }
})

Deno.test('accepts only the current service key', () => {
  setEnv({
    SUPABASE_SECRET_KEYS: '{"default":"secret-new"}',
    SUPABASE_SERVICE_ROLE_KEY: 'service-old',
  })
  assertEquals(isServiceRequest(request({ Authorization: 'Bearer secret-new' })), true)
  assertEquals(isServiceRequest(request({ apikey: 'secret-new' })), true)
  assertEquals(isServiceRequest(request({ Authorization: 'Bearer service-old' })), false)
  assertEquals(isServiceRequest(request({ Authorization: 'Bearer x-secret-new' })), false)
  assertEquals(isServiceRequest(request({})), false)
})

Deno.test('rejects every request when no key is configured', () => {
  setEnv({})
  assertEquals(isServiceRequest(request({})), false)
  assertEquals(isServiceRequest(request({ apikey: '' })), false)
})
