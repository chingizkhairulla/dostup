import { escapeIlike } from './profiles.ts'

Deno.test('treats search wildcards as plain characters', () => {
  const cases = [
    ['%', '\\%'],
    ['a_b*', 'a\\_b\\*'],
    ['a\\b', 'a\\\\b'],
    ['Алихан Смагулов', 'Алихан Смагулов'],
  ]
  for (const [value, expected] of cases) {
    if (escapeIlike(value) !== expected) throw new Error(`${value} -> ${escapeIlike(value)}`)
  }
})
