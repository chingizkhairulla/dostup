import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { assertCanManageProduct, type Caller } from './session.ts'

type ScheduleRow = { id: string; product_id: string; teacher_id: string | null }

export async function manageableScheduleIds(
  supabase: SupabaseClient,
  caller: Caller,
  scheduleIds: string[],
): Promise<string[]> {
  if (!scheduleIds.length) return []
  const { data } = await supabase
    .from('schedules')
    .select('id, product_id, teacher_id')
    .in('id', [...new Set(scheduleIds)])
  const schedules = ((data ?? []) as ScheduleRow[])
    .filter((schedule) => caller.kind === 'creator' || schedule.teacher_id === caller.userId)

  const allowedProducts = new Set<string>()
  for (const productId of new Set(schedules.map((schedule) => schedule.product_id))) {
    if (await assertCanManageProduct(supabase, caller, productId)) allowedProducts.add(productId)
  }
  return schedules.filter((schedule) => allowedProducts.has(schedule.product_id)).map((schedule) => schedule.id)
}

export async function canManageSchedule(
  supabase: SupabaseClient,
  caller: Caller,
  scheduleId: string,
): Promise<boolean> {
  return (await manageableScheduleIds(supabase, caller, [scheduleId])).length > 0
}

export function pickFields(source: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]))
}
