import { hasAllowedProductLinks, isAllowedLink } from './links.ts'

function check(actual: boolean, expected: boolean, name: string) {
  if (actual !== expected) throw new Error(name)
}

Deno.test('accepts web links, stored files and empty values', () => {
  for (const link of ['https://pay.kaspi.kz/a', 'HTTP://example.com', 'zoom.us/j/1', 's3://bucket/file.pdf', '', null, undefined]) {
    check(isAllowedLink(link), true, String(link))
  }
})

Deno.test('rejects links that run code', () => {
  for (const link of ['javascript:alert(1)', '\u0001javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,1', 1]) {
    check(isAllowedLink(link), false, String(link))
  }
})

Deno.test('checks payment links inside price options', () => {
  check(hasAllowedProductLinks({ pricing_options: [{ kaspi_link: 'https://pay.kaspi.kz/a' }] }), true, 'safe option')
  check(hasAllowedProductLinks({ pricing_options: [{ kaspi_link: 'javascript:alert(1)' }] }), false, 'unsafe option')
})
