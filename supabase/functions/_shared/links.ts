const ALLOWED_SCHEMES = ['http', 'https', 's3']

export function isAllowedLink(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true
  if (typeof value !== 'string') return false
  const scheme = value.replace(/[^!-\uffff]/g, '').match(/^([a-z][a-z0-9+.-]*):/i)
  return !scheme || ALLOWED_SCHEMES.includes(scheme[1].toLowerCase())
}

export function hasAllowedProductLinks(product: Record<string, unknown>): boolean {
  const options = Array.isArray(product.pricing_options) ? product.pricing_options : []
  return isAllowedLink(product.kaspi_link)
    && isAllowedLink(product.telegram_link)
    && options.every((option) => isAllowedLink(option?.kaspi_link))
}

/** The group link buyers get after paying: a full web address, null when there is none. */
export function groupLink(value: unknown): { ok: true; link: string | null } | { ok: false } {
  if (value === null || value === undefined) return { ok: true, link: null }
  if (typeof value !== 'string') return { ok: false }
  const text = value.trim()
  if (!text) return { ok: true, link: null }
  if (text.length > 500 || !/^https?:\/\//i.test(text)) return { ok: false }
  try {
    return { ok: true, link: new URL(text).href }
  } catch {
    return { ok: false }
  }
}
