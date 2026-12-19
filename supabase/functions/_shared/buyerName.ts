import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

export const NAME_PART_MAX = 60

/** One part of a person's name: trimmed, inner spaces collapsed, cut to the column limit. */
export function parseNamePart(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw.trim().replace(/\s+/g, ' ').slice(0, NAME_PART_MAX)
}

/**
 * First and last name from a request. An older client sends one "displayName":
 * the first word goes to the first name, the rest to the last name.
 */
export function namesFromBody(body: Record<string, unknown>): { firstName: string; lastName: string } {
  let firstName = parseNamePart(body.firstName)
  let lastName = parseNamePart(body.lastName)
  if (!firstName && !lastName && typeof body.displayName === 'string') {
    const [first, ...rest] = body.displayName.trim().split(/\s+/)
    firstName = parseNamePart(first)
    lastName = parseNamePart(rest.join(' '))
  }
  return { firstName, lastName }
}

/**
 * The name lives only in the buyer profile. Its display_name is derived from it by a DB trigger,
 * so every place that shows the person (messages, schedule, the seller's lists) changes with it.
 */
export async function saveBuyerName(
  supabase: SupabaseClient,
  profileId: string,
  firstName: string,
  lastName: string,
): Promise<{ displayName: string | null } | { error: string }> {
  const { data, error } = await supabase
    .from('profiles')
    .update({ first_name: firstName || null, last_name: lastName || null })
    .eq('id', profileId)
    .eq('type', 'buyer')
    .select('display_name')
    .maybeSingle()
  if (error) return { error: error.message }
  return { displayName: (data?.display_name as string | null) ?? null }
}
