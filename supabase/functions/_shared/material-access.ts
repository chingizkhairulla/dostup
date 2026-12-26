import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { buyerProductAccess, type BuyerProductAccess } from './subscription.ts'

export interface MaterialAccessRow {
  id: string
  product_id: string
  parent_id?: string | null
  available_at?: string | null
  deleted_at?: string | null
  show_on_trial?: boolean
  allow_view?: boolean
  allow_download?: boolean
}

/** A folder's access restrictions also apply when a descendant is opened directly. */
function accessThroughFolders(
  material: MaterialAccessRow,
  lookup: (id: string) => MaterialAccessRow | undefined,
  trial: boolean,
): { availableAt: string | null } | null {
  let current: MaterialAccessRow | undefined = material
  let availableAt: string | null = null
  const visited = new Set<string>()
  while (current) {
    if (visited.has(current.id) || current.product_id !== material.product_id ||
        current.deleted_at || (trial && !current.show_on_trial)) return null
    visited.add(current.id)
    if (current.available_at && (!availableAt || Date.parse(current.available_at) > Date.parse(availableAt))) {
      availableAt = current.available_at
    }
    if (!current.parent_id) return { availableAt }
    current = lookup(current.parent_id)
  }
  return null
}

export function filterBuyerMaterials<T extends MaterialAccessRow & {
  title: string; content?: string | null; file_url?: string | null; cover_url?: string | null;
}>(materials: T[], access: Map<string, BuyerProductAccess>): T[] {
  const rows = new Map(materials.map(material => [material.id, material]))
  const now = Date.now()
  return materials.flatMap(material => {
    const level = access.get(material.product_id)
    if (!level) return []
    const visibility = accessThroughFolders(material, id => rows.get(id), false)
    if (!visibility) return []
    // On a trial, materials the seller did not mark "show on trial" stay in the list, locked:
    // the title only, nothing that opens.
    if (level === 'trial' && !accessThroughFolders(material, id => rows.get(id), true)) {
      return [{ ...material, trial_locked: true, content: null, file_url: null, cover_url: null }]
    }
    const available_at = visibility.availableAt
    if (available_at && Date.parse(available_at) > now) {
      const title = material.title === material.file_url ? '' : material.title
      return [{ ...material, title, available_at, content: null, file_url: null, cover_url: null }]
    }
    return [{ ...material, available_at }]
  })
}

export async function buyerCanOpenMaterial(
  supabase: SupabaseClient,
  userId: string,
  material: MaterialAccessRow,
  download = false,
): Promise<boolean> {
  const level = (await buyerProductAccess(supabase, userId, material.product_id)).get(material.product_id)
  if (!level || (download ? material.allow_download === false : material.allow_view === false)) return false
  const rows = new Map<string, MaterialAccessRow>([[material.id, material]])
  let parentId = material.parent_id
  while (parentId && !rows.has(parentId)) {
    const { data } = await supabase.from('materials').select('id, product_id, parent_id, available_at, deleted_at, show_on_trial')
      .eq('id', parentId).eq('product_id', material.product_id).maybeSingle()
    if (!data) return false
    rows.set(data.id, data)
    parentId = data.parent_id
  }
  const visibility = accessThroughFolders(material, id => rows.get(id), level === 'trial')
  return !!visibility && (!visibility.availableAt || Date.parse(visibility.availableAt) <= Date.now())
}

export async function materialForStoragePath(supabase: SupabaseClient, path: string, productId: string) {
  const legacy = !path.startsWith('s3://')
  const base = Deno.env.get('SUPABASE_URL') || ''
  const paths = legacy ? [
    path,
    ...['public', 'sign', 'authenticated'].map(kind => `${base}/storage/v1/object/${kind}/materials/${path}`),
  ] : [path]
  const { data } = await supabase.from('materials').select(
    'id, product_id, parent_id, available_at, deleted_at, show_on_trial, allow_view, allow_download',
  ).or(paths.map(file => `file_url.eq."${file.replace(/["\\]/g, '\\$&')}",cover_url.eq."${file.replace(/["\\]/g, '\\$&')}"`).join(','))
    .eq('product_id', productId)
    .is('deleted_at', null)
    .limit(1)
    .maybeSingle()
  return data as MaterialAccessRow | null
}
