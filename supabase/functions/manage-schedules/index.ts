import { json, optionsResponse } from '../_shared/http.ts'
import { isAllowedLink } from '../_shared/links.ts'
import {
  assertCanManageProduct,
  creatorProductIds,
  resolveCaller,
  serviceClient,
  unauthorized,
  forbidden,
} from '../_shared/session.ts'
import { canManageSchedule, manageableScheduleIds, pickFields } from '../_shared/scheduleAccess.ts'
import { buyerScheduleScope, buyerUsableScheduleIds } from '../_shared/subscription.ts'
import { serve } from '../_shared/serve.ts'

type Supabase = ReturnType<typeof serviceClient>
type Student = { id: string; name: string; phone: string | null }
type StudentRef = { simple_user_id: string | null; buyer_profile_id: string | null }

const SCHEDULE_FIELDS = ['title', 'event_type', 'max_participants'] as const
const SLOT_FIELDS = [
  'date',
  'start_time',
  'end_time',
  'is_available',
  'max_participants',
  'title',
  'description',
  'image_url',
  'location',
  'lesson_link',
] as const

const studentOf = (booking: StudentRef) => booking.buyer_profile_id || booking.simple_user_id

async function loadStudents(supabase: Supabase, bookings: StudentRef[]): Promise<Map<string, Student>> {
  const legacyIds = [...new Set(bookings.map((b) => b.simple_user_id).filter(Boolean))] as string[]
  const profileIds = [...new Set(bookings.map((b) => b.buyer_profile_id).filter(Boolean))] as string[]
  const { data: users } = legacyIds.length
    ? await supabase.from('simple_users').select('id, name, phone').in('id', legacyIds)
    : { data: [] as Student[] }
  const { data: profiles } = profileIds.length
    ? await supabase.from('profiles').select('id, display_name').in('id', profileIds)
    : { data: [] as { id: string; display_name: string | null }[] }
  const students = new Map<string, Student>()
  for (const user of users ?? []) students.set(user.id, { id: user.id, name: user.name, phone: user.phone })
  for (const profile of profiles ?? []) {
    students.set(profile.id, { id: profile.id, name: profile.display_name || '', phone: null })
  }
  return students
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const body = await req.json().catch(() => ({}))
    const action = String(body.action || '')
    const supabase = serviceClient()
    const caller = await resolveCaller(supabase, body)
    if (!caller) return unauthorized()

    const productIdsForCaller = async (): Promise<string[]> => {
      if (caller.kind === 'creator') return creatorProductIds(supabase, caller.accountId)
      if (caller.role === 'teacher') {
        const { data } = await supabase
          .from('product_teachers')
          .select('product_id')
          .eq('profile_id', caller.userId)
        return (data ?? []).map((r: { product_id: string }) => r.product_id)
      }
      return []
    }

    if (action === 'me') {
      if (caller.kind !== 'user') return json({ userId: null })
      return json({ userId: caller.userId, name: caller.name, role: caller.role })
    }

    if (action === 'list_notifications') {
      if (caller.kind !== 'user' || caller.role !== 'teacher') return forbidden()
      const { data, error } = await supabase
        .from('app_notifications')
        .select('id, product_id, kind, title, body, params, url, created_at')
        .eq('teacher_user_id', caller.userId)
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) return json({ error: error.message }, 500)
      return json({ notifications: data ?? [] })
    }

    // The teacher's working range from the slot wizard; the "Move lesson" suggestions use it.
    const workingHoursKey = (): string | null => {
      if (caller.kind === 'creator') return `creator:${caller.accountId}`
      if (caller.role === 'teacher') return `profile:${caller.userId}`
      return null
    }

    if (action === 'get_working_hours') {
      const key = workingHoursKey()
      if (!key) return forbidden()
      const { data } = await supabase
        .from('schedule_working_hours')
        .select('work_start, work_end')
        .eq('owner_key', key)
        .maybeSingle()
      if (!data) return json({ workingHours: null })
      return json({
        workingHours: { start: String(data.work_start).slice(0, 5), end: String(data.work_end).slice(0, 5) },
      })
    }

    if (action === 'set_working_hours') {
      const key = workingHoursKey()
      if (!key) return forbidden()
      const start = String(body.start || '')
      const end = String(body.end || '')
      if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || end <= start) {
        return json({ error: 'Bad input' }, 400)
      }
      const { error } = await supabase
        .from('schedule_working_hours')
        .upsert({ owner_key: key, work_start: start, work_end: end, updated_at: new Date().toISOString() })
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'list_products') {
      const ids = await productIdsForCaller()
      if (!ids.length) return json({ products: [] })
      const { data } = await supabase.from('products').select('id, title').in('id', ids)
      return json({ products: data ?? [] })
    }

    if (action === 'list_schedules') {
      const ids = Array.isArray(body.productIds) ? body.productIds.filter((x: unknown) => typeof x === 'string') : []
      const allowed = await productIdsForCaller()
      const filtered = ids.length ? ids.filter((id: string) => allowed.includes(id)) : allowed
      if (!filtered.length) return json({ schedules: [] })
      let q = supabase.from('schedules').select('*, product:products(title)').in('product_id', filtered)
      if (caller.kind === 'user' && caller.role === 'teacher') {
        q = q.eq('teacher_id', caller.userId)
      } else if (body.creatorOnly) {
        q = q.is('teacher_id', null)
      }
      const { data, error } = await q
      if (error) return json({ error: error.message }, 500)
      return json({ schedules: data ?? [] })
    }

    if (action === 'list_slots') {
      const scheduleIds = Array.isArray(body.scheduleIds) ? body.scheduleIds.filter((x: unknown) => typeof x === 'string') : []
      if (!scheduleIds.length) return json({ slots: [] })
      for (const sid of scheduleIds) {
        if (!(await canManageSchedule(supabase, caller, sid))) return forbidden()
      }
      let q = supabase.from('time_slots').select('*').in('schedule_id', scheduleIds)
      if (body.fromDate) q = q.gte('date', body.fromDate)
      if (body.toDate) q = q.lte('date', body.toDate)
      const { data, error } = await q.order('date').order('start_time')
      if (error) return json({ error: error.message }, 500)
      return json({ slots: data ?? [] })
    }

    if (action === 'list_slot_dates') {
      const scheduleId = String(body.scheduleId || '')
      if (!scheduleId) return json({ dates: [] })
      if (!(await canManageSchedule(supabase, caller, scheduleId))) return forbidden()
      const { data } = await supabase.from('time_slots').select('date').eq('schedule_id', scheduleId).order('date')
      const dates = [...new Set((data ?? []).map((s: { date: string }) => s.date))]
      return json({ dates })
    }

    if (action === 'list_bookings_for_slots') {
      const slotIds = Array.isArray(body.slotIds) ? body.slotIds.filter((x: unknown) => typeof x === 'string') : []
      if (!slotIds.length) return json({ bookings: [] })
      const { data: slotRows } = await supabase.from('time_slots').select('id, schedule_id').in('id', slotIds)
      const slots = (slotRows ?? []) as { id: string; schedule_id: string }[]
      const scheduleIds = [...new Set(slots.map((slot) => slot.schedule_id))]
      const managed = new Set(await manageableScheduleIds(supabase, caller, scheduleIds))
      const usable = new Set(caller.kind === 'user' ? await buyerUsableScheduleIds(supabase, caller.userId, scheduleIds) : [])
      const visibleSlotIds = slots
        .filter((slot) => managed.has(slot.schedule_id) || usable.has(slot.schedule_id))
        .map((slot) => slot.id)
      if (!visibleSlotIds.length) return json({ bookings: [] })
      const { data, error } = await supabase
        .from('simple_bookings')
        .select('id, time_slot_id, simple_user_id, buyer_profile_id, schedule_id, status, created_at')
        .in('time_slot_id', visibleSlotIds)
      if (error) return json({ error: error.message }, 500)
      type Row = StudentRef & { schedule_id: string }
      const bookings = (data ?? []) as Row[]
      const canSeeStudent = (b: Row) =>
        managed.has(b.schedule_id) || (caller.kind === 'user' && studentOf(b) === caller.userId)
      const students = await loadStudents(supabase, bookings.filter(canSeeStudent))
      return json({
        bookings: bookings.map((b) => {
          if (!canSeeStudent(b)) return { ...b, simple_user_id: null, buyer_profile_id: null, user: null }
          const studentId = studentOf(b)
          return { ...b, simple_user_id: studentId, user: (studentId && students.get(studentId)) || null }
        }),
      })
    }

    if (action === 'list_outgoing_reschedules') {
      const ids = await productIdsForCaller()
      if (!ids.length) return json({ requests: [] })
      let q = supabase
        .from('reschedule_requests')
        .select('id, booking_id, new_date, new_time, status')
        .in('product_id', ids)
        .eq('status', 'pending')
      if (caller.kind === 'user') q = q.eq('requested_by', 'teacher').eq('teacher_id', caller.userId)
      else q = q.eq('requested_by', 'creator')
      const { data, error } = await q
      if (error) return json({ error: error.message }, 500)
      return json({ requests: data ?? [] })
    }

    if (action === 'create_schedule') {
      const productId = String(body.productId || '')
      const title = String(body.title || '').trim()
      if (!productId || !title) return json({ error: 'Bad input' }, 400)
      if (!(await assertCanManageProduct(supabase, caller, productId))) return forbidden()
      const row: Record<string, unknown> = {
        product_id: productId,
        title,
        event_type: body.eventType === 'group' ? 'group' : 'individual',
        max_participants: body.maxParticipants != null ? Number(body.maxParticipants) : null,
      }
      if (caller.kind === 'user') row.teacher_id = caller.userId
      const { data, error } = await supabase.from('schedules').insert(row).select().single()
      if (error) return json({ error: error.message }, 500)
      return json({ schedule: data })
    }

    if (action === 'update_schedule') {
      const id = String(body.id || '')
      const updates = pickFields(body.updates ?? {}, SCHEDULE_FIELDS)
      if (!id) return json({ error: 'Missing id' }, 400)
      if (!Object.keys(updates).length) return json({ error: 'Bad input' }, 400)
      if (!(await canManageSchedule(supabase, caller, id))) return forbidden()
      const { data, error } = await supabase.from('schedules').update(updates).eq('id', id).select().single()
      if (error) return json({ error: error.message }, 500)
      return json({ schedule: data })
    }

    if (action === 'delete_schedule') {
      const id = String(body.id || '')
      if (!id) return json({ error: 'Missing id' }, 400)
      if (!(await canManageSchedule(supabase, caller, id))) return forbidden()
      const { error } = await supabase.from('schedules').delete().eq('id', id)
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'create_slots') {
      const slots = Array.isArray(body.slots) ? body.slots : []
      if (!slots.length) return json({ error: 'No slots' }, 400)
      const scheduleId = String(slots[0].schedule_id || body.scheduleId || '')
      if (slots.some((s: any) => s.schedule_id && s.schedule_id !== scheduleId)) return json({ error: 'Bad input' }, 400)
      if (!(await canManageSchedule(supabase, caller, scheduleId))) return forbidden()

      // Deduplicate: avoid creating slots that already exist for this schedule on the same date and start_time
      const dates = Array.from(new Set(slots.map((s: any) => String(s.date))))
      const { data: existingSlots } = await supabase
        .from('time_slots')
        .select('date, start_time')
        .eq('schedule_id', scheduleId)
        .in('date', dates)

      const existingSet = new Set((existingSlots || []).map((s: any) => `${s.date}_${String(s.start_time).slice(0, 5)}`))
      if (!slots.every((s: any) => isAllowedLink(s.lesson_link))) return json({ error: 'Invalid link' }, 400)
      const newSlots = slots
        .filter((s: any) => !existingSet.has(`${s.date}_${String(s.start_time).slice(0, 5)}`))
        .map((s: any) => ({ ...pickFields(s, SLOT_FIELDS), schedule_id: scheduleId }))

      if (newSlots.length === 0) {
        return json({ slots: [], count: 0 })
      }

      const { data, error } = await supabase.from('time_slots').insert(newSlots).select()
      if (error) return json({ error: error.message }, 500)
      return json({ slots: data ?? [], count: newSlots.length })
    }

    if (action === 'delete_slot') {
      const slotId = String(body.slotId || '')
      if (!slotId) return json({ error: 'Missing slotId' }, 400)
      const { data: slot } = await supabase.from('time_slots').select('schedule_id').eq('id', slotId).maybeSingle()
      if (!slot) return json({ error: 'Not found' }, 404)
      if (!(await canManageSchedule(supabase, caller, slot.schedule_id))) return forbidden()
      const { error } = await supabase.from('time_slots').delete().eq('id', slotId)
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'delete_slots') {
      const scheduleId = String(body.scheduleId || '')
      if (!scheduleId) return json({ error: 'Missing scheduleId' }, 400)
      if (!(await canManageSchedule(supabase, caller, scheduleId))) return forbidden()
      let q = supabase.from('time_slots').delete().eq('schedule_id', scheduleId)
      if (body.dates !== 'all' && Array.isArray(body.dates)) q = q.in('date', body.dates)
      const { error } = await q
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'delete_slot_with_bookings') {
      const slotId = String(body.slotId || '')
      const reasons = Array.isArray(body.reasons) ? body.reasons : []
      const comment = typeof body.comment === 'string' ? body.comment : null
      if (!slotId) return json({ error: 'Missing slotId' }, 400)
      const { data: slotData } = await supabase
        .from('time_slots')
        .select('date, start_time, schedule_id')
        .eq('id', slotId)
        .maybeSingle()
      if (!slotData) return json({ error: 'Not found' }, 404)
      if (!(await canManageSchedule(supabase, caller, slotData.schedule_id))) return forbidden()

      const { data: slotBookings } = await supabase
        .from('simple_bookings')
        .select('id, simple_user_id, buyer_profile_id')
        .eq('time_slot_id', slotId)

      if (slotBookings?.length) {
        const { data: scheduleData } = await supabase
          .from('schedules')
          .select('id, title, product_id, product:products(title)')
          .eq('id', slotData.schedule_id)
          .single()
        const students = await loadStudents(supabase, slotBookings)
        const cancelledBy = caller.kind === 'creator' ? 'creator' : 'teacher'
        const cancellationRecords = slotBookings.map((b: StudentRef & { id: string }) => {
          const studentId = studentOf(b)
          const student = studentId ? students.get(studentId) : null
          return {
            booking_id: b.id,
            product_id: scheduleData?.product_id || '',
            product_title: (scheduleData?.product as { title?: string } | null)?.title || '',
            schedule_id: scheduleData?.id || null,
            schedule_title: scheduleData?.title || null,
            simple_user_id: studentId,
            user_name: student?.name || '—',
            user_phone: student?.phone || null,
            slot_date: slotData.date,
            slot_time: slotData.start_time,
            cancelled_by: cancelledBy,
            cancellation_reasons: reasons,
            cancellation_comment: comment,
          }
        })
        const { error: cancError } = await supabase.from('booking_cancellations').insert(cancellationRecords)
        if (cancError) return json({ error: cancError.message }, 500)
      }

      const { error: bookingsError } = await supabase.from('simple_bookings').delete().eq('time_slot_id', slotId)
      if (bookingsError) return json({ error: bookingsError.message }, 500)
      const { error: slotError } = await supabase.from('time_slots').delete().eq('id', slotId)
      if (slotError) return json({ error: slotError.message }, 500)
      return json({ ok: true })
    }

    if (action === 'update_slot') {
      const slotId = String(body.slotId || '')
      const updates = pickFields(body.updates ?? {}, SLOT_FIELDS)
      if (!slotId) return json({ error: 'Missing slotId' }, 400)
      if (!Object.keys(updates).length) return json({ error: 'Bad input' }, 400)
      const { data: slot } = await supabase.from('time_slots').select('schedule_id').eq('id', slotId).maybeSingle()
      if (!slot) return json({ error: 'Not found' }, 404)
      if (!(await canManageSchedule(supabase, caller, slot.schedule_id))) return forbidden()
      if (!isAllowedLink(updates.lesson_link)) return json({ error: 'Invalid link' }, 400)
      const { error } = await supabase.from('time_slots').update(updates).eq('id', slotId)
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'set_lesson_link') {
      const scheduleId = String(body.scheduleId || '')
      const link = typeof body.link === 'string' ? body.link : null
      if (!isAllowedLink(link)) return json({ error: 'Invalid link' }, 400)
      if (!scheduleId) return json({ error: 'Missing scheduleId' }, 400)
      if (!(await canManageSchedule(supabase, caller, scheduleId))) return forbidden()
      let q = supabase.from('time_slots').update({ lesson_link: link }).eq('schedule_id', scheduleId)
      if (body.dates !== 'all' && Array.isArray(body.dates)) q = q.in('date', body.dates)
      const { error } = await q
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'student_list_schedules') {
      if (caller.kind !== 'user') return forbidden()
      const productIds = Array.isArray(body.productIds) ? body.productIds.filter((x: unknown) => typeof x === 'string') : []
      if (!productIds.length) return json({ schedules: [] })
      const scope = await buyerScheduleScope(supabase, caller.userId)
      const filtered = productIds.filter((id: string) => scope.productIds.includes(id))
      if (!filtered.length) return json({ schedules: [] })
      const { data: purchases } = await supabase
        .from('simple_purchases')
        .select('product_id, assigned_teacher_id, can_choose_teacher')
        .eq('buyer_profile_id', caller.userId)
        .eq('status', 'completed')
        .in('product_id', filtered)
      const { data, error } = await supabase.from('schedules').select('*').in('product_id', filtered)
      if (error) return json({ error: error.message }, 500)
      // The seller's single author schedule may live under another of their products.
      type ProductOwner = { id: string; creator_account_id: string | null }
      type Schedule = { id: string; product_id: string; teacher_id: string | null }
      const { data: products } = await supabase.from('products').select('id, creator_account_id').in('id', filtered)
      const purchasedProducts = (products ?? []) as ProductOwner[]
      const creatorIds = [...new Set(purchasedProducts.flatMap((p) => p.creator_account_id ? [p.creator_account_id] : []))]
      let shared: Schedule[] = []
      let sellerProducts: ProductOwner[] = []
      const sellers = new Map<string, string>()
      if (creatorIds.length) {
        const [{ data: related }, { data: accounts }] = await Promise.all([
          supabase.from('products').select('id, creator_account_id').in('creator_account_id', creatorIds),
          supabase.from('creator_accounts').select('id, display_name, login, profiles(display_name)').in('id', creatorIds),
        ])
        sellerProducts = (related ?? []) as ProductOwner[]
        for (const account of accounts ?? []) {
          const profile = Array.isArray(account.profiles) ? account.profiles[0] : account.profiles
          sellers.set(account.id, profile?.display_name || account.display_name || account.login)
        }
        const otherIds = sellerProducts.map((p) => p.id).filter((id) => !filtered.includes(id))
        if (otherIds.length) {
          const { data: extra } = await supabase.from('schedules').select('*').in('product_id', otherIds).is('teacher_id', null)
          shared = extra ?? []
        }
      }
      const owned = (data ?? []) as Schedule[]
      const productsWithAuthorSchedule = new Set(owned.filter((s) => !s.teacher_id).map((s) => s.product_id))
      const ownerByProduct = new Map([...purchasedProducts, ...sellerProducts].map((p) => [p.id, p.creator_account_id]))
      const teacherIds = [...new Set(owned.flatMap((s) => s.teacher_id ? [s.teacher_id] : []))]
      const { data: teachers } = teacherIds.length
        ? await supabase.from('simple_users').select('id, name').in('id', teacherIds)
        : { data: [] as { id: string; name: string }[] }
      const teacherName = new Map((teachers ?? []).map((teacher) => [teacher.id, teacher.name]))
      const schedules = [...owned, ...shared].map((schedule) => {
        const creator = ownerByProduct.get(schedule.product_id)
        const accessible_product_ids = purchasedProducts.filter((p) => p.id === schedule.product_id ||
          (!schedule.teacher_id && !!creator && p.creator_account_id === creator && !productsWithAuthorSchedule.has(p.id)))
          .map((p) => p.id)
        return {
          ...schedule, accessible_product_ids,
          seller_name: creator ? sellers.get(creator) ?? null : null,
          teacher_name: schedule.teacher_id ? teacherName.get(schedule.teacher_id) ?? null : null,
        }
      })
      return json({ schedules, purchases: purchases ?? [] })
    }

    if (action === 'student_list_slots') {
      if (caller.kind !== 'user') return forbidden()
      const scheduleIds = Array.isArray(body.scheduleIds) ? body.scheduleIds.filter((x: unknown) => typeof x === 'string') : []
      if (!scheduleIds.length) return json({ slots: [] })
      const allowedSchedules = await buyerUsableScheduleIds(supabase, caller.userId, scheduleIds)
      if (!allowedSchedules.length) return json({ slots: [] })
      const { data, error } = await supabase
        .from('time_slots')
        .select('*')
        .in('schedule_id', allowedSchedules)
        .order('date')
        .order('start_time')
      if (error) return json({ error: error.message }, 500)
      if (body.withBookingCounts === true) {
        const counts = new Map<string, number>()
        const own = new Map<string, string>()
        for (let offset = 0; ; offset += 500) {
          const { data: rows, error: bookingError } = await supabase.from('simple_bookings')
            .select('id, time_slot_id, buyer_profile_id, simple_user_id')
            .in('schedule_id', allowedSchedules).eq('status', 'confirmed').order('id').range(offset, offset + 499)
          if (bookingError) return json({ error: bookingError.message }, 500)
          for (const row of rows ?? []) {
            counts.set(row.time_slot_id, (counts.get(row.time_slot_id) ?? 0) + 1)
            if ((row.buyer_profile_id || row.simple_user_id) === caller.userId) own.set(row.time_slot_id, row.id)
          }
          if (!rows || rows.length < 500) break
        }
        return json({ slots: (data ?? []).map((slot) => ({
          ...slot, booked_count: counts.get(slot.id) ?? 0, booking_id: own.get(slot.id) ?? null,
        })) })
      }
      return json({ slots: data ?? [] })
    }

    if (action === 'create_google_meet_link') {
      if (caller.kind === 'user' && caller.role !== 'teacher') return forbidden()
      const clientId = Deno.env.get('GOOGLE_CLIENT_ID')
      const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET')
      if (!clientId || !clientSecret) {
        return json({ error: 'Google credentials not configured' }, 500)
      }

      // Try teacher/creator's own token first
      let refreshToken: string | null = null
      const callerId = caller.kind === 'creator' ? caller.accountId : caller.userId
      if (callerId) {
        const { data: tokenRow } = await supabase
          .from('teacher_google_tokens')
          .select('refresh_token')
          .eq('user_id', callerId)
          .maybeSingle()
        if (tokenRow?.refresh_token) refreshToken = tokenRow.refresh_token
      }
      if (!refreshToken) refreshToken = Deno.env.get('GOOGLE_REFRESH_TOKEN') || null
      if (!refreshToken) return json({ error: 'No Google token available' }, 500)

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      })
      const tokenData = await tokenRes.json()
      if (!tokenData.access_token) {
        console.error('Failed to get access token:', tokenData)
        return json({ error: 'Failed to get Google access token' }, 500)
      }

      const eventTitle = String(body.title || 'Урок')
      const startIso = body.startIso ? String(body.startIso) : new Date().toISOString()
      const endIso = body.endIso ? String(body.endIso) : new Date(Date.now() + 60 * 60 * 1000).toISOString()

      const eventRes = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${tokenData.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: eventTitle,
          start: { dateTime: startIso, timeZone: 'UTC' },
          end: { dateTime: endIso, timeZone: 'UTC' },
          conferenceData: {
            createRequest: {
              requestId: crypto.randomUUID(),
              conferenceSolutionKey: { type: 'hangoutsMeet' },
            },
          },
        }),
      })
      const eventData = await eventRes.json()
      const meetLink = eventData?.conferenceData?.entryPoints?.find(
        (ep: { entryPointType: string }) => ep.entryPointType === 'video'
      )?.uri || null

      if (!meetLink) {
        console.error('Failed to create Meet link:', eventData)
        return json({ error: 'Failed to create Google Meet link' }, 500)
      }

      return json({ meetLink })
    }

    if (action === 'get_google_oauth_url') {
      const clientId = Deno.env.get('GOOGLE_CLIENT_ID')
      if (!clientId) return json({ error: 'Google not configured' }, 500)
      const redirectUri = 'https://trydostup.online/auth/google/meet-callback'
      const scope = 'https://www.googleapis.com/auth/calendar.events'
      const callerId = caller.kind === 'creator' ? caller.accountId : caller.userId
      const state = btoa(JSON.stringify({ userId: callerId }))
      const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scope)}&access_type=offline&prompt=consent&state=${encodeURIComponent(state)}`
      return json({ url })
    }

    if (action === 'save_google_meet_token') {
      const code = String(body.code || '')
      const stateStr = String(body.state || '')
      if (!code || !stateStr) return json({ error: 'Missing code or state' }, 400)
      let userId: string
      try {
        const decoded = JSON.parse(atob(decodeURIComponent(stateStr)))
        userId = decoded.userId
      } catch {
        return json({ error: 'Invalid state' }, 400)
      }
      const callerId = caller.kind === 'creator' ? caller.accountId : caller.userId
      if (userId !== callerId) return forbidden()
      const clientId = Deno.env.get('GOOGLE_CLIENT_ID')
      const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET')
      const redirectUri = 'https://trydostup.online/auth/google/meet-callback'
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId!, client_secret: clientSecret!, code, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
      })
      const tokenData = await tokenRes.json()
      if (!tokenData.refresh_token) {
        console.error('No refresh_token from Google:', tokenData)
        return json({ error: 'No refresh token received' }, 400)
      }
      await supabase.from('teacher_google_tokens').upsert({ user_id: userId, refresh_token: tokenData.refresh_token, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
      return json({ ok: true })
    }

    if (action === 'check_google_token') {
      const callerId = caller.kind === 'creator' ? caller.accountId : caller.userId
      if (!callerId) return json({ hasToken: false })
      const { data } = await supabase.from('teacher_google_tokens').select('id').eq('user_id', callerId).maybeSingle()
      return json({ hasToken: Boolean(data) })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error('manage-schedules error', e)
    return json({ error: 'Internal error' }, 500)
  }
})
