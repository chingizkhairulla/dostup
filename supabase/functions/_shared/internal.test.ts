import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isInternalRequest } from './internal.ts'

function assertEquals(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`Expected ${expected}, got ${actual}`)
}

function request(headers: Record<string, string>) {
  return new Request('http://localhost', { headers })
}

function database(value: string | null, error: unknown = null) {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: () => Promise.resolve({ data: value === null ? null : { value }, error }),
  }
  return { from: () => query } as unknown as SupabaseClient
}

function setKeys() {
  Deno.env.delete('SUPABASE_SECRET_KEYS')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-key')
}

Deno.test('accepts the database secret and the service key', async () => {
  setKeys()
  assertEquals(await isInternalRequest(request({ 'x-internal-secret': 'right' }), database('right')), true)
  assertEquals(await isInternalRequest(request({ Authorization: 'Bearer service-key' }), database(null)), true)
})

Deno.test('rejects a missing or wrong secret and the public key', async () => {
  setKeys()
  assertEquals(await isInternalRequest(request({}), database('right')), false)
  assertEquals(await isInternalRequest(request({ 'x-internal-secret': 'wrong' }), database('right')), false)
  assertEquals(await isInternalRequest(request({ apikey: 'public-key' }), database('right')), false)
})

Deno.test('rejects everyone when the secret is not set or cannot be read', async () => {
  setKeys()
  assertEquals(await isInternalRequest(request({ 'x-internal-secret': 'any' }), database(null)), false)
  assertEquals(await isInternalRequest(request({ 'x-internal-secret': '' }), database('')), false)
  assertEquals(
    await isInternalRequest(request({ 'x-internal-secret': 'right' }), database('right', { message: 'down' })),
    false,
  )
})
