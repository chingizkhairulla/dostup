type PaymentFields = {
  kaspi_link?: string | null
  kaspi_phone?: string | null
  kaspi_card?: string | null
}

export type ProductWithPaymentDetails = PaymentFields & {
  id: string
  price: number
  creator_account_id?: string | null
  is_paused?: boolean | null
  pricing_options?: (PaymentFields & { price?: number })[] | null
}

export type LinkedPaymentMethod = {
  id: string
  profile_id: string
  type: 'link' | 'phone' | 'card'
  bank: 'kaspi' | 'halyk' | 'freedom' | 'other' | null
  bank_name: string | null
  value: string
  sort_order: number
}

export function hasPaymentDetails(value: PaymentFields) {
  return !!(value.kaspi_link?.trim() || value.kaspi_phone?.trim() || value.kaspi_card?.trim())
}

export function selectLinkedPaymentDetails(methods: LinkedPaymentMethod[], sellerProfile: string) {
  const eligible = methods
    .filter((method) => method.profile_id === sellerProfile && method.value.trim())
    .sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))
  const link = eligible.find((method) => method.type === 'link')
  const bankMethod = eligible.find((method) => method.type !== 'link' && method.bank)
  // The checkout displays one bank label for cards and phone transfers.
  const bankMethods = eligible.filter((method) =>
    method.bank === bankMethod?.bank && method.bank_name === bankMethod?.bank_name
  )
  const phone = bankMethods.find((method) => method.type === 'phone')
  const card = bankMethods.find((method) => method.type === 'card')
  return {
    kaspi_link: link?.value.trim() ?? null,
    kaspi_phone: phone?.value.trim() ?? null,
    kaspi_card: card?.value.trim() ?? null,
    bank: bankMethod?.bank ?? null,
    bank_name: bankMethod?.bank_name ?? null,
  }
}

export function needsLinkedPaymentDetails(product: ProductWithPaymentDetails) {
  const options = Array.isArray(product.pricing_options) ? product.pricing_options : []
  return Boolean(
    product.creator_account_id && !product.is_paused &&
    (product.price > 0 || options.some((option) => (option.price ?? 0) > 0)) &&
    !hasPaymentDetails(product) && !options.some(hasPaymentDetails)
  )
}
