import { namesFromBody, parseNamePart } from './buyerName.ts'

Deno.test('first and last name come trimmed and cut to the column limit', () => {
  if (parseNamePart('  Аружан   Мария ') !== 'Аружан Мария') throw new Error('spaces')
  if (parseNamePart('я'.repeat(80)).length !== 60) throw new Error('limit')
  if (parseNamePart(5) !== '') throw new Error('not a string')
})

Deno.test('an older client sending one name gets it split: first word, then the rest', () => {
  const names = namesFromBody({ displayName: 'Аружан Касымова Нурлановна' })
  if (names.firstName !== 'Аружан' || names.lastName !== 'Касымова Нурлановна') throw new Error(JSON.stringify(names))
  const both = namesFromBody({ firstName: 'Ару', lastName: 'Кас', displayName: 'X Y' })
  if (both.firstName !== 'Ару' || both.lastName !== 'Кас') throw new Error(JSON.stringify(both))
})
