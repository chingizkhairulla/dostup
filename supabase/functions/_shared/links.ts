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
