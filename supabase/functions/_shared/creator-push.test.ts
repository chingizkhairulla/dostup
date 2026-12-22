import { addressTokens } from './creatorPush.ts'

function assertEquals(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`Expected ${expected}, got ${actual}`)
}

const query = { eq: (column: string, value: string) => `${column}=${value}` }

Deno.test('addresses only the given person', () => {
  assertEquals(addressTokens(query, 'account', 'creator'), 'creator_account_id=account')
  assertEquals(addressTokens(query, 'profile', 'student'), 'user_id=profile')
})

Deno.test('addresses nobody when the person is unknown', () => {
  for (const role of ['creator', 'student', 'teacher']) {
    assertEquals(addressTokens(query, null, role), null)
  }
})
