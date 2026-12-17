import type { serviceClient } from './session.ts'

import {
  hasPaymentDetails,
  needsLinkedPaymentDetails,
  selectLinkedPaymentDetails,
  type LinkedPaymentMethod,
  type ProductWithPaymentDetails,
} from './paymentFields.ts'

export async function fillLinkedPaymentDetails<T extends ProductWithPaymentDetails>(
  supabase: ReturnType<typeof serviceClient>,
  products: T[],
) {
  const candidates = products.filter(needsLinkedPaymentDetails)
  if (!candidates.length) return products

  const { data: links, error } = await supabase
    .from('product_payment_methods')
    .select('product_id, payment_methods(id, profile_id, type, bank, bank_name, value, sort_order)')
    .in('product_id', candidates.map((product) => product.id))
  // Projects without the payment-methods migrations only use the product fields.
  if (error?.code === 'PGRST205' || error?.code === '42P01') return products
  if (error) throw error
  if (!links?.length) return products

  const { data: sellers, error: sellerError } = await supabase
    .from('creator_accounts')
    .select('id, profile_id')
    .in('id', [...new Set(candidates.map((product) => product.creator_account_id!))])
  if (sellerError) throw sellerError
  const profiles = new Map<string, string>((sellers ?? []).map((seller) => [seller.id, seller.profile_id]))
  const methodsByProduct = new Map<string, LinkedPaymentMethod[]>()
  for (const link of links as unknown as { product_id: string; payment_methods: LinkedPaymentMethod | null }[]) {
    if (!link.payment_methods) continue
    const methods = methodsByProduct.get(link.product_id) ?? []
    methods.push(link.payment_methods)
    methodsByProduct.set(link.product_id, methods)
  }

  return products.map((product) => {
    const methods = methodsByProduct.get(product.id)
    const profile = profiles.get(product.creator_account_id ?? "")
    if (!methods || !profile) return product
    const fields = selectLinkedPaymentDetails(methods, profile)
    return hasPaymentDetails(fields) ? { ...product, ...fields } : product
  })
}
