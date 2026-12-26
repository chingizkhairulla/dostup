import { json, optionsResponse } from '../_shared/http.ts'
import {
  assertCanManageProduct,
  productIdForSchedule,
  resolveCaller,
  serviceClient,
  unauthorized,
  forbidden,
} from '../_shared/session.ts'
import { canManageSchedule, manageableScheduleIds } from '../_shared/scheduleAccess.ts'
import { buyerUsableScheduleIds } from '../_shared/subscription.ts'
import { answerTrialLessonCheck, pendingTrialLessonChecks, trialBookingCheck } from '../_shared/trial.ts'
import {
  DEFAULT_WORK_END,
  DEFAULT_WORK_START,
  type FreeSlot,
  type Interval,
  type MoveRole,
  fromInstant,
  moveStatus,
  slotInterval,
  slotsReplacedBy,
} from '../_shared/lessonMove.ts'
import { serve } from '../_shared/serve.ts'

type Supabase = ReturnType<typeof serviceClient>
type Caller = NonNullable<Awaited<ReturnType<typeof resolveCaller>>>

type SlotRow = {
  id: string
  date: string
  start_time: string
  end_time: string
  schedule_id: string
  max_participants: number | null
  is_available: boolean | null
  lesson_link: string | null
  title: string | null
  description: string | null
  image_url: string | null
  location: string | null
}

const SLOT_COLUMNS =
  'id, date, start_time, end_time, schedule_id, max_participants, is_available, lesson_link, title, description, image_url, location'

type MoveTarget = {
  role: MoveRole
  slot: SlotRow
  schedule: { id: string; product_id: string; teacher_id: string | null; event_type: string | null; max_participants: number | null }
  productTitle: string
  // Confirmed bookings on the slot: id and the student's profile id.
  bookings: { id: string; studentId: string | null }[]
  // Schedules whose slots belong to the same teacher.
  teacherScheduleIds: string[]
  // Students whose other lessons also block the time (individual lessons only).
  studentIds: string[]
  // Key of the teacher's working range.
  ownerKey: string
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function slotCapacity(slot: SlotRow, schedule: MoveTarget['schedule']): number {
  return slot.max_participants ?? (schedule.event_type === 'individual' ? 1 : (schedule.max_participants ?? 1))
}

// Who may move this lesson, and everything the time check needs to know about it.
async function loadMoveTarget(supabase: Supabase, caller: Caller, body: Record<string, unknown>): Promise<MoveTarget | Response> {
  const bookingId = typeof body.bookingId === 'string' ? body.bookingId : ''
  const slotIdInput = typeof body.slotId === 'string' ? body.slotId : ''
  let slotId = slotIdInput
  let role: MoveRole = 'teacher'

  if (bookingId) {
    if (caller.kind !== 'user') return forbidden()
    const { data: booking } = await supabase
      .from('simple_bookings')
      .select('id, time_slot_id, buyer_profile_id, simple_user_id, status')
      .eq('id', bookingId)
      .maybeSingle()
    if (!booking || booking.status !== 'confirmed') return json({ error: 'Not found' }, 404)
    if ((booking.buyer_profile_id || booking.simple_user_id) !== caller.userId) return forbidden()
    slotId = booking.time_slot_id
    role = 'student'
  }
  if (!slotId) return json({ error: 'Bad input' }, 400)

  const { data: slot } = await supabase.from('time_slots').select(SLOT_COLUMNS).eq('id', slotId).maybeSingle()
  if (!slot) return json({ error: 'Slot not found' }, 404)
  const { data: schedule } = await supabase
    .from('schedules')
    .select('id, product_id, teacher_id, event_type, max_participants')
    .eq('id', slot.schedule_id)
    .maybeSingle()
  if (!schedule) return json({ error: 'Schedule not found' }, 404)

  if (role === 'teacher' && !(await canManageSchedule(supabase, caller, schedule.id))) return forbidden()

  const { data: bookingRows } = await supabase
    .from('simple_bookings')
    .select('id, buyer_profile_id, simple_user_id')
    .eq('time_slot_id', slot.id)
    .eq('status', 'confirmed')
  const bookings = (bookingRows ?? []).map((b: { id: string; buyer_profile_id: string | null; simple_user_id: string | null }) => ({
    id: b.id,
    studentId: b.buyer_profile_id || b.simple_user_id,
  }))

  const individual = slotCapacity(slot as SlotRow, schedule) <= 1
  // Only a one-student lesson can be moved by the student; a group lesson only by the teacher.
  if (role === 'student' && (!individual || bookings.length !== 1)) return forbidden()

  const { data: product } = await supabase
    .from('products')
    .select('title, creator_account_id')
    .eq('id', schedule.product_id)
    .maybeSingle()

  let teacherScheduleIds: string[] = [schedule.id]
  let ownerKey = `product:${schedule.product_id}`
  if (schedule.teacher_id) {
    ownerKey = `profile:${schedule.teacher_id}`
    const { data } = await supabase.from('schedules').select('id').eq('teacher_id', schedule.teacher_id)
    teacherScheduleIds = (data ?? []).map((r: { id: string }) => r.id)
  } else if (product?.creator_account_id) {
    ownerKey = `creator:${product.creator_account_id}`
    const { data: products } = await supabase.from('products').select('id').eq('creator_account_id', product.creator_account_id)
    const productIds = (products ?? []).map((p: { id: string }) => p.id)
    if (productIds.length) {
      const { data } = await supabase.from('schedules').select('id').in('product_id', productIds).is('teacher_id', null)
      teacherScheduleIds = (data ?? []).map((r: { id: string }) => r.id)
    }
  }
  if (!teacherScheduleIds.includes(schedule.id)) teacherScheduleIds.push(schedule.id)

  const studentIds = individual
    ? bookings.map((b) => b.studentId).filter((x): x is string => !!x)
    : []

  return {
    role,
    slot: slot as SlotRow,
    schedule,
    productTitle: product?.title || '',
    bookings,
    teacherScheduleIds,
    studentIds,
    ownerKey,
  }
}

// Lessons and free slots around [from, to] (minutes since epoch), excluding the lesson itself.
async function loadMoveSurroundings(
  supabase: Supabase,
  target: MoveTarget,
  from: number,
  to: number,
): Promise<{ busy: Interval[]; freeSlots: FreeSlot[] }> {
  const fromDate = addDays(fromInstant(from).date, -1)
  const toDate = addDays(fromInstant(to).date, 1)

  const { data: slots, error: slotsError } = await supabase
    .from('time_slots')
    .select('id, date, start_time, end_time, is_available')
    .in('schedule_id', target.teacherScheduleIds)
    .gte('date', fromDate)
    .lte('date', toDate)
  if (slotsError) throw slotsError
  const others = (slots ?? []).filter((s: { id: string }) => s.id !== target.slot.id)
  const ids = others.map((s: { id: string }) => s.id)
  const booked = new Set<string>()
  if (ids.length) {
    const { data: rows, error } = await supabase
      .from('simple_bookings')
      .select('time_slot_id')
      .in('time_slot_id', ids)
      .eq('status', 'confirmed')
    if (error) throw error
    for (const r of rows ?? []) booked.add((r as { time_slot_id: string }).time_slot_id)
  }

  const busy: Interval[] = []
  const freeSlots: FreeSlot[] = []
  for (const s of others as { id: string; date: string; start_time: string; end_time: string; is_available: boolean | null }[]) {
    const interval = slotInterval(s.date, s.start_time, s.end_time)
    if (booked.has(s.id) || s.is_available === false) busy.push(interval)
    else freeSlots.push({ ...interval, id: s.id })
  }

  for (const studentId of target.studentIds) {
    const { data: rows, error } = await supabase
      .from('simple_bookings')
      .select('id, time_slot_id, time_slots (date, start_time, end_time)')
      .or(`buyer_profile_id.eq.${studentId},simple_user_id.eq.${studentId}`)
      .eq('status', 'confirmed')
    if (error) throw error
    type Embedded = { date: string; start_time: string; end_time: string }
    for (const r of (rows ?? []) as unknown as { time_slot_id: string; time_slots: Embedded | Embedded[] | null }[]) {
      const t = Array.isArray(r.time_slots) ? r.time_slots[0] : r.time_slots
      if (r.time_slot_id === target.slot.id || !t) continue
      if (t.date < fromDate || t.date > toDate) continue
      busy.push(slotInterval(t.date, t.start_time, t.end_time))
    }
  }

  return { busy, freeSlots }
}

async function workingHours(supabase: Supabase, ownerKey: string): Promise<{ start: string; end: string }> {
  const { data } = await supabase
    .from('schedule_working_hours')
    .select('work_start, work_end')
    .eq('owner_key', ownerKey)
    .maybeSingle()
  return {
    start: data?.work_start ? String(data.work_start).slice(0, 5) : DEFAULT_WORK_START,
    end: data?.work_end ? String(data.work_end).slice(0, 5) : DEFAULT_WORK_END,
  }
}

const TIME_RE = /^\d{2}:\d{2}(:\d{2})?$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

type BookingDetails = {
  id: string
  status: string
  buyer_profile_id: string | null
  simple_user_id: string | null
  schedule_id: string
  time_slot: { id: string; date: string; start_time: string; end_time: string } | null
  schedule: { product_id: string; product: { title: string } | null } | null
}

async function loadBooking(supabase: Supabase, bookingId: string): Promise<BookingDetails | null> {
  const { data } = await supabase
    .from('simple_bookings')
    .select(`
      id, status, buyer_profile_id, simple_user_id, schedule_id,
      time_slot:time_slots(id, date, start_time, end_time),
      schedule:schedules(product_id, product:products(title))
    `)
    .eq('id', bookingId)
    .maybeSingle()
  return data as unknown as BookingDetails | null
}

async function requestSide(
  supabase: Supabase,
  caller: Caller,
  scheduleId: string | null,
  studentId: string | null,
): Promise<'student' | 'teacher' | null> {
  if (caller.kind === 'user' && caller.userId === studentId) return 'student'
  return scheduleId && (await canManageSchedule(supabase, caller, scheduleId)) ? 'teacher' : null
}

function slotEndFromDuration(currentStart: string, currentEnd: string, newStart: string): string {
  const [sh, sm] = currentStart.split(':').map(Number)
  const [eh, em] = currentEnd.split(':').map(Number)
  const durationMin = eh * 60 + em - (sh * 60 + sm)
  const [nh, nm] = newStart.split(':').map(Number)
  const endTotal = nh * 60 + nm + durationMin
  return `${String(Math.floor(endTotal / 60) % 24).padStart(2, '0')}:${String(endTotal % 60).padStart(2, '0')}:00`
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const body = await req.json().catch(() => ({}))
    const action = String(body.action || '')
    const supabase = serviceClient()
    const caller = await resolveCaller(supabase, body)
    if (!caller) return unauthorized()

    if (action === 'list_mine') {
      if (caller.kind !== 'user') return forbidden()
      const { data, error } = await supabase
        .from('simple_bookings')
        .select('*, time_slots (id, date, start_time, end_time), schedules (id, title, event_type)')
        .eq('buyer_profile_id', caller.userId)
        .order('created_at', { ascending: false })
      if (error) return json({ error: error.message }, 500)
      return json({ bookings: data ?? [] })
    }

    if (action === 'create') {
      if (caller.kind !== 'user') return forbidden()
      const timeSlotId = String(body.timeSlotId || '')
      const scheduleId = String(body.scheduleId || '')
      if (!timeSlotId || !scheduleId) return json({ error: 'Bad input' }, 400)
      // Asked at once, not one after another: the buyer waits for all of it after the tap.
      const [productId, usable, { data: slot }] = await Promise.all([
        productIdForSchedule(supabase, scheduleId),
        buyerUsableScheduleIds(supabase, caller.userId, [scheduleId]),
        supabase
          .from('time_slots')
          .select('id, is_available, date, start_time')
          .eq('id', timeSlotId)
          .maybeSingle(),
      ])
      if (!productId) return json({ error: 'Schedule not found' }, 404)
      if (!usable.length) return forbidden()
      if (!slot || !slot.is_available) return json({ error: 'Slot not available' }, 400)

      // On a trial: only one time, and for "period" nothing after the trial ends.
      const trialCheck = await trialBookingCheck(supabase, caller.userId, productId, slot)
      if (!trialCheck.ok) return json({ error: trialCheck.error, code: trialCheck.code, productId }, 409)

      const { data: booked, error } = await supabase.rpc('create_buyer_slot_booking', {
        p_buyer_id: caller.userId,
        p_schedule_id: scheduleId,
        p_slot_id: timeSlotId,
      })
      if (error) return json({ error: error.message }, 500)
      if (!booked?.booking) return json({ error: 'Slot not available', code: booked?.code }, 409)
      const data = booked.booking as { id: string }
      // The one trial booking moved to another time: the earlier booking goes once the new one is in.
      const replaced = trialCheck.replaceBookingIds?.filter((id) => id !== data.id) ?? []
      if (replaced.length) await supabase.from('simple_bookings').delete().in('id', replaced)
      return json({ booking: data, moved: replaced.length > 0 })
    }

    // "Пробный урок прошёл?": the seller's open questions and their answers.
    if (action === 'trial_lesson_checks') {
      if (caller.kind !== 'creator') return forbidden()
      return json(await pendingTrialLessonChecks(supabase, caller.accountId))
    }

    if (action === 'answer_trial_lesson') {
      if (caller.kind !== 'creator') return forbidden()
      const productId = String(body.productId || '')
      const buyerProfileId = String(body.buyerProfileId || '')
      const timeSlotId = String(body.timeSlotId || '')
      if (!productId || !buyerProfileId || !timeSlotId || typeof body.held !== 'boolean') {
        return json({ error: 'Bad input' }, 400)
      }
      const { data: product } = await supabase.from('products').select('creator_account_id').eq('id', productId).maybeSingle()
      if (product?.creator_account_id !== caller.accountId) return forbidden()
      await answerTrialLessonCheck(supabase, { productId, buyerProfileId, timeSlotId, held: body.held })
      return json({ ok: true })
    }

    if (action === 'cancel') {
      const bookingId = String(body.bookingId || '')
      if (!bookingId) return json({ error: 'Missing bookingId' }, 400)
      const { data: booking } = await supabase
        .from('simple_bookings')
        .select(`
          id, simple_user_id, buyer_profile_id, schedule_id,
          time_slot:time_slots(date, start_time),
          schedule:schedules(id, title, product_id, product:products(id, title))
        `)
        .eq('id', bookingId)
        .maybeSingle()
      if (!booking) return json({ error: 'Not found' }, 404)

      const productId = (booking as { schedule?: { product_id?: string } }).schedule?.product_id
      let cancelledBy = 'student'
      const bookingBuyerId = (booking as { buyer_profile_id?: string | null }).buyer_profile_id
        || booking.simple_user_id
      if (caller.kind === 'user' && caller.userId === bookingBuyerId) {
        cancelledBy = 'student'
      } else if (await canManageSchedule(supabase, caller, booking.schedule_id)) {
        cancelledBy = caller.kind === 'creator' ? 'creator' : 'teacher'
      } else {
        return forbidden()
      }

      const { data: student } = booking.simple_user_id
        ? await supabase.from('simple_users').select('name, phone').eq('id', booking.simple_user_id).maybeSingle()
        : { data: null }
      const { data: buyerProfile } = bookingBuyerId && !student
        ? await supabase.from('profiles').select('display_name').eq('id', bookingBuyerId).maybeSingle()
        : { data: null }

      await supabase.from('booking_cancellations').insert({
        booking_id: bookingId,
        user_name: student?.name || buyerProfile?.display_name || (caller.kind === 'user' ? caller.name : 'Ученик'),
        simple_user_id: bookingBuyerId || booking.simple_user_id,
        product_title: (booking as { schedule?: { product?: { title?: string } } }).schedule?.product?.title || '',
        product_id: productId,
        schedule_id: (booking as { schedule?: { id?: string } }).schedule?.id,
        schedule_title: (booking as { schedule?: { title?: string } }).schedule?.title || '',
        slot_date: (booking as { time_slot?: { date?: string } }).time_slot?.date,
        slot_time: (booking as { time_slot?: { start_time?: string } }).time_slot?.start_time,
        cancelled_by: cancelledBy,
        cancellation_reasons: Array.isArray(body.reasons) ? body.reasons : [],
        cancellation_comment: typeof body.comment === 'string' ? body.comment : null,
      })

      const { error } = await supabase.from('simple_bookings').delete().eq('id', bookingId)
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'list_cancellations') {
      const productIds = Array.isArray(body.productIds) ? body.productIds.filter((x: unknown) => typeof x === 'string') : []
      if (caller.kind === 'user' && caller.role !== 'teacher') {
        const { data } = await supabase
          .from('booking_cancellations')
          .select('*')
          .eq('simple_user_id', caller.userId)
          .order('cancelled_at', { ascending: false })
        return json({ cancellations: data ?? [] })
      }
      if (!productIds.length) return json({ cancellations: [] })
      for (const pid of productIds) {
        if (!(await assertCanManageProduct(supabase, caller, pid))) return forbidden()
      }
      const { data } = await supabase
        .from('booking_cancellations')
        .select('*')
        .in('product_id', productIds)
        .order('cancelled_at', { ascending: false })
      if (caller.kind === 'creator') return json({ cancellations: data ?? [] })
      const cancellations = (data ?? []) as { schedule_id: string | null }[]
      const own = await manageableScheduleIds(supabase, caller, cancellations.flatMap((c) => c.schedule_id ? [c.schedule_id] : []))
      return json({ cancellations: cancellations.filter((c) => c.schedule_id && own.includes(c.schedule_id)) })
    }

    if (action === 'list_reschedule_requests') {
      if (caller.kind === 'user' && caller.role !== 'teacher') {
        const { data } = await supabase
          .from('reschedule_requests')
          .select('*')
          .eq('simple_user_id', caller.userId)
          .eq('status', body.status || 'pending')
        return json({ requests: data ?? [] })
      }
      const productIds = Array.isArray(body.productIds) ? body.productIds.filter((x: unknown) => typeof x === 'string') : []
      const scheduleIds = Array.isArray(body.scheduleIds) ? body.scheduleIds.filter((x: unknown) => typeof x === 'string') : []
      let wantedScheduleIds = scheduleIds
      if (!wantedScheduleIds.length && productIds.length) {
        const { data: rows } = await supabase.from('schedules').select('id').in('product_id', productIds)
        wantedScheduleIds = (rows ?? []).map((r: { id: string }) => r.id)
      }
      const allowedScheduleIds = await manageableScheduleIds(supabase, caller, wantedScheduleIds)
      if (!allowedScheduleIds.length) return json({ requests: [] })
      let q = supabase.from('reschedule_requests').select('*').in('schedule_id', allowedScheduleIds)
      if (body.status) q = q.eq('status', body.status)
      if (body.requestedBy) q = q.eq('requested_by', body.requestedBy)
      const { data } = await q
      const userIds = [...new Set((data ?? []).map((r: { simple_user_id: string | null }) => r.simple_user_id).filter(Boolean))] as string[]
      const { data: users } = userIds.length
        ? await supabase.from('simple_users').select('id, name').in('id', userIds)
        : { data: [] as { id: string; name: string }[] }
      const userMap = new Map((users ?? []).map((u) => [u.id, u.name]))
      return json({
        requests: (data ?? []).map((r: { simple_user_id: string | null }) => ({
          ...r,
          user_name: r.simple_user_id ? userMap.get(r.simple_user_id) || 'Ученик' : 'Ученик',
        })),
      })
    }

    if (action === 'create_reschedule_request') {
      const bookingId = String(body.bookingId || '')
      if (!bookingId && !body.slotId) return json({ error: 'Missing bookingId' }, 400)

      const newDate = String(body.newDate || '')
      const newTime = String(body.newTime || body.newStartTime || '')
      if (!DATE_RE.test(newDate) || !TIME_RE.test(newTime)) return json({ error: 'Bad input' }, 400)

      const slotId = String(body.slotId || '')
      if (!slotId) {
        const booking = await loadBooking(supabase, bookingId)
        if (!booking || booking.status !== 'confirmed' || !booking.time_slot) return json({ error: 'Not found' }, 404)
        const studentId = booking.buyer_profile_id || booking.simple_user_id
        if (caller.kind !== 'user' || caller.userId !== studentId) return forbidden()
        await supabase.from('reschedule_requests').delete().eq('booking_id', bookingId).eq('status', 'pending')
        const { error } = await supabase.from('reschedule_requests').insert({
          booking_id: bookingId,
          simple_user_id: studentId,
          schedule_id: booking.schedule_id,
          product_id: booking.schedule?.product_id,
          product_title: booking.schedule?.product?.title || '',
          old_date: booking.time_slot.date,
          old_time: booking.time_slot.start_time,
          new_date: newDate,
          new_time: newTime,
          reasons: Array.isArray(body.reasons) ? body.reasons : [],
          comment: typeof body.comment === 'string' ? body.comment : null,
          status: 'pending',
          requested_by: 'student',
        })
        if (error) return json({ error: error.message }, 500)
        return json({ ok: true })
      }

      const { data: slot } = await supabase
        .from('time_slots')
        .select('date, start_time, schedule_id, schedule:schedules(product_id, product:products(title))')
        .eq('id', slotId)
        .maybeSingle()
      if (!slot) return json({ error: 'Slot not found' }, 404)
      if (!(await canManageSchedule(supabase, caller, slot.schedule_id))) return forbidden()

      const { data: bookings } = await supabase
        .from('simple_bookings')
        .select('id, simple_user_id, buyer_profile_id')
        .eq('time_slot_id', slotId)
        .eq('status', 'confirmed')
      if (!bookings?.length) return json({ error: 'No bookings to reschedule' }, 400)

      const schedule = slot.schedule as unknown as BookingDetails['schedule']
      for (const booking of bookings) {
        await supabase.from('reschedule_requests').delete().eq('booking_id', booking.id).eq('status', 'pending')
        const { error } = await supabase.from('reschedule_requests').insert({
          booking_id: booking.id,
          simple_user_id: booking.buyer_profile_id || booking.simple_user_id,
          schedule_id: slot.schedule_id,
          product_id: schedule?.product_id,
          product_title: schedule?.product?.title || '',
          old_date: slot.date,
          old_time: slot.start_time,
          new_date: newDate,
          new_time: newTime,
          reasons: Array.isArray(body.reasons) ? body.reasons : [],
          comment: typeof body.comment === 'string' ? body.comment : null,
          status: 'pending',
          requested_by: caller.kind === 'creator' ? 'creator' : 'teacher',
          teacher_id: caller.kind === 'user' ? caller.userId : null,
        })
        if (error) return json({ error: error.message }, 500)
      }
      return json({ ok: true })
    }

    if (action === 'cancel_reschedule_request') {
      const requestId = String(body.requestId || '')
      if (!requestId) return json({ error: 'Missing requestId' }, 400)
      const { data: row } = await supabase.from('reschedule_requests').select('*').eq('id', requestId).maybeSingle()
      if (!row) return json({ error: 'Not found' }, 404)
      const booking = await loadBooking(supabase, row.booking_id)
      const studentId = booking ? booking.buyer_profile_id || booking.simple_user_id : row.simple_user_id
      const side = await requestSide(supabase, caller, booking?.schedule_id ?? row.schedule_id, studentId)
      if (!side) return forbidden()
      if (side === 'student' && row.requested_by !== 'student') return forbidden()
      const { error } = await supabase.from('reschedule_requests').delete().eq('id', requestId).eq('status', 'pending')
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true })
    }

    if (action === 'approve_reschedule') {
      const requestId = String(body.requestId || '')
      if (!requestId) return json({ error: 'Missing requestId' }, 400)
      const { data: request } = await supabase.from('reschedule_requests').select('*').eq('id', requestId).maybeSingle()
      if (!request) return json({ error: 'Not found' }, 404)

      const booking = await loadBooking(supabase, request.booking_id)
      if (!booking?.time_slot) return json({ error: 'Not found' }, 404)
      const studentId = booking.buyer_profile_id || booking.simple_user_id
      const side = await requestSide(supabase, caller, booking.schedule_id, studentId)
      if (!side) return forbidden()
      if ((side === 'student') === (request.requested_by === 'student')) return forbidden()

      const { data: approved, error: updateError } = await supabase
        .from('reschedule_requests')
        .update({ status: 'approved', responded_at: new Date().toISOString() })
        .eq('id', requestId)
        .eq('status', 'pending')
        .select('id')
      if (updateError) return json({ error: updateError.message }, 500)
      if (!approved?.length) return json({ error: 'Already answered' }, 409)

      const { error: slotError } = await supabase
        .from('time_slots')
        .update({
          date: request.new_date,
          start_time: request.new_time,
          end_time: slotEndFromDuration(booking.time_slot.start_time, booking.time_slot.end_time, request.new_time),
        })
        .eq('id', booking.time_slot.id)
      if (slotError) return json({ error: slotError.message }, 500)

      if (side === 'teacher') {
        await supabase.from('booking_reschedules').insert({
          booking_id: booking.id,
          simple_user_id: studentId,
          schedule_id: booking.schedule_id,
          product_id: booking.schedule?.product_id,
          product_title: booking.schedule?.product?.title || '',
          old_date: booking.time_slot.date,
          old_time: booking.time_slot.start_time,
          new_date: request.new_date,
          new_time: request.new_time,
          rescheduled_by: caller.kind === 'creator' ? 'creator' : 'teacher',
          reasons: ['Запрос ученика подтверждён'],
        })
      }
      return json({ ok: true })
    }

    if (action === 'reject_reschedule') {
      const requestId = String(body.requestId || '')
      if (!requestId) return json({ error: 'Missing requestId' }, 400)
      const { data: request } = await supabase.from('reschedule_requests').select('*').eq('id', requestId).maybeSingle()
      if (!request) return json({ error: 'Not found' }, 404)
      const booking = await loadBooking(supabase, request.booking_id)
      if (!booking?.time_slot) return json({ error: 'Not found' }, 404)
      const studentId = booking.buyer_profile_id || booking.simple_user_id
      const side = await requestSide(supabase, caller, booking.schedule_id, studentId)
      if (!side) return forbidden()
      if ((side === 'student') === (request.requested_by === 'student')) return forbidden()
      const { data: rejected, error } = await supabase
        .from('reschedule_requests')
        .update({
          status: 'rejected',
          response_comment: typeof body.comment === 'string' ? body.comment : null,
          responded_at: new Date().toISOString(),
        })
        .eq('id', requestId)
        .eq('status', 'pending')
        .select('id')
      if (error) return json({ error: error.message }, 500)
      if (!rejected?.length) return json({ error: 'Already answered' }, 409)
      return json({ ok: true })
    }

    if (action === 'reschedule_slot') {
      const slotId = String(body.slotId || '')
      const newDate = String(body.newDate || '')
      const newStart = String(body.newStartTime || '')
      const newEnd = String(body.newEndTime || '')
      if (!slotId || !DATE_RE.test(newDate) || !TIME_RE.test(newStart) || !TIME_RE.test(newEnd)) {
        return json({ error: 'Bad input' }, 400)
      }

      const { data: slot } = await supabase
        .from('time_slots')
        .select('date, start_time, schedule_id, schedule:schedules(product_id, product:products(title))')
        .eq('id', slotId)
        .maybeSingle()
      if (!slot) return json({ error: 'Slot not found' }, 404)
      if (!(await canManageSchedule(supabase, caller, slot.schedule_id))) return forbidden()

      const { error: updateError } = await supabase
        .from('time_slots')
        .update({ date: newDate, start_time: newStart, end_time: newEnd })
        .eq('id', slotId)
      if (updateError) return json({ error: updateError.message }, 500)

      const { data: bookings } = await supabase
        .from('simple_bookings')
        .select('id, simple_user_id, buyer_profile_id')
        .eq('time_slot_id', slotId)
        .eq('status', 'confirmed')
      if (!bookings?.length) return json({ ok: true })

      const schedule = slot.schedule as unknown as BookingDetails['schedule']
      for (const booking of bookings) {
        await supabase.from('booking_reschedules').insert({
          booking_id: booking.id,
          simple_user_id: booking.buyer_profile_id || booking.simple_user_id,
          schedule_id: slot.schedule_id,
          product_id: schedule?.product_id,
          product_title: schedule?.product?.title || '',
          old_date: slot.date,
          old_time: slot.start_time,
          new_date: newDate,
          new_time: newStart,
          rescheduled_by: caller.kind === 'creator' ? 'creator' : 'teacher',
          reasons: Array.isArray(body.reasons) ? body.reasons : [],
          comment: typeof body.comment === 'string' ? body.comment : null,
        })
      }
      return json({ ok: true })
    }

    // Everything the "Move lesson" window needs to colour a time and to suggest times:
    // the lesson, other lessons and free slots around [from, to], and the working range.
    if (action === 'move_context') {
      const target = await loadMoveTarget(supabase, caller, body)
      if (target instanceof Response) return target
      const original = slotInterval(target.slot.date, target.slot.start_time, target.slot.end_time)
      const from = Number(body.from)
      const to = Number(body.to)
      const windowFrom = Number.isFinite(from) ? from : original.start - 1440
      let windowTo = Number.isFinite(to) ? to : original.end + 1440
      // Never more than a week at once.
      if (windowTo - windowFrom > 7 * 1440) windowTo = windowFrom + 7 * 1440
      const { busy, freeSlots } = await loadMoveSurroundings(supabase, target, windowFrom, windowTo)
      const hours = await workingHours(supabase, target.ownerKey)
      return json({
        role: target.role,
        original,
        busy,
        freeSlots,
        workStart: hours.start,
        workEnd: hours.end,
        now: Math.floor(Date.now() / 60000),
      })
    }

    // Moves the lesson at once, without asking the other side. The time is checked here again:
    // the past and other lessons are refused; a student may not take only part of a free slot.
    if (action === 'move_lesson') {
      const target = await loadMoveTarget(supabase, caller, body)
      if (target instanceof Response) return target
      const newDate = String(body.newDate || '')
      const newStart = String(body.newStart || '')
      const newEnd = String(body.newEnd || '')
      if (!DATE_RE.test(newDate) || !TIME_RE.test(newStart) || !TIME_RE.test(newEnd)) {
        return json({ error: 'Bad input' }, 400)
      }
      const original = slotInterval(target.slot.date, target.slot.start_time, target.slot.end_time)
      const candidate = slotInterval(newDate, newStart, newEnd)
      if (candidate.end - candidate.start > 24 * 60) return json({ error: 'Bad input' }, 400)
      const { busy, freeSlots } = await loadMoveSurroundings(supabase, target, candidate.start, candidate.end)
      const status = moveStatus({
        candidate,
        original,
        busy,
        freeSlots,
        role: target.role,
        now: Math.floor(Date.now() / 60000),
      })
      if (status === 'same') return json({ ok: true, unchanged: true })
      if (status === 'busy') return json({ error: 'busy' }, 409)

      const start = `${newStart.slice(0, 5)}:00`
      const end = `${newEnd.slice(0, 5)}:00`
      const replaced = slotsReplacedBy(candidate, freeSlots).map((s) => s.id)
      if (replaced.length) {
        // Only slots that are still empty: a student may have booked one a moment ago.
        const { data: stillBooked } = await supabase
          .from('simple_bookings')
          .select('time_slot_id')
          .in('time_slot_id', replaced)
          .eq('status', 'confirmed')
        if (stillBooked?.length) return json({ error: 'busy' }, 409)
        const { error } = await supabase.from('time_slots').delete().in('id', replaced)
        if (error) return json({ error: error.message }, 500)
      }

      if (target.role === 'teacher') {
        // The teacher's lesson moves as is: the old slot does not stay.
        const { error } = await supabase
          .from('time_slots')
          .update({ date: newDate, start_time: start, end_time: end })
          .eq('id', target.slot.id)
        if (error) return json({ error: error.message }, 500)
      } else {
        // A student's move leaves the old time as a free slot and puts the lesson on a new one.
        const old = target.slot
        const { data: created, error } = await supabase
          .from('time_slots')
          .insert({
            schedule_id: old.schedule_id,
            date: newDate,
            start_time: start,
            end_time: end,
            max_participants: old.max_participants ?? 1,
            is_available: old.is_available ?? true,
            lesson_link: old.lesson_link,
            title: old.title,
            description: old.description,
            image_url: old.image_url,
            location: old.location,
          })
          .select('id')
          .single()
        if (error || !created) return json({ error: error?.message || 'Insert failed' }, 500)
        const { error: moveError } = await supabase
          .from('simple_bookings')
          .update({ time_slot_id: created.id })
          .eq('id', target.bookings[0].id)
        if (moveError) {
          await supabase.from('time_slots').delete().eq('id', created.id)
          return json({ error: moveError.message }, 500)
        }
      }

      // Older pending requests for these bookings no longer make sense.
      const bookingIds = target.bookings.map((b) => b.id)
      if (bookingIds.length) {
        await supabase.from('reschedule_requests').delete().in('booking_id', bookingIds).eq('status', 'pending')
        const rescheduledBy = target.role === 'student' ? 'student' : caller.kind === 'creator' ? 'creator' : 'teacher'
        await supabase.from('booking_reschedules').insert(
          target.bookings.map((b) => ({
            booking_id: b.id,
            simple_user_id: b.studentId,
            schedule_id: target.schedule.id,
            product_id: target.schedule.product_id,
            product_title: target.productTitle,
            old_date: target.slot.date,
            old_time: target.slot.start_time,
            new_date: newDate,
            new_time: start,
            rescheduled_by: rescheduledBy,
            reasons: [],
            comment: null,
          })),
        )
      }
      return json({ ok: true })
    }

    if (action === 'list_reschedules') {
      if (caller.kind === 'user' && caller.role !== 'teacher') {
        const { data } = await supabase
          .from('booking_reschedules')
          .select('*')
          .eq('simple_user_id', caller.userId)
          .order('created_at', { ascending: false })
          .limit(100)
        return json({ reschedules: data ?? [] })
      }
      // Seller or teacher: lessons their students moved themselves.
      const productIds = Array.isArray(body.productIds) ? body.productIds.filter((x: unknown) => typeof x === 'string') : []
      if (!productIds.length) return json({ reschedules: [] })
      for (const pid of productIds) {
        if (!(await assertCanManageProduct(supabase, caller, pid))) return forbidden()
      }
      let q = supabase
        .from('booking_reschedules')
        .select('*')
        .in('product_id', productIds)
        .eq('rescheduled_by', 'student')
      const scheduleIds = Array.isArray(body.scheduleIds) ? body.scheduleIds.filter((x: unknown) => typeof x === 'string') : []
      if (scheduleIds.length) q = q.in('schedule_id', scheduleIds)
      if (caller.kind === 'user') {
        const { data: rows } = await supabase.from('schedules').select('id').in('product_id', productIds)
        const own = await manageableScheduleIds(supabase, caller, (rows ?? []).map((r: { id: string }) => r.id))
        q = q.in('schedule_id', own)
      }
      const { data } = await q.order('created_at', { ascending: false }).limit(100)
      const userIds = [...new Set((data ?? []).map((r: { simple_user_id: string | null }) => r.simple_user_id).filter(Boolean))] as string[]
      const { data: profiles } = userIds.length
        ? await supabase.from('profiles').select('id, display_name').in('id', userIds)
        : { data: [] as { id: string; display_name: string | null }[] }
      const names = new Map((profiles ?? []).map((p: { id: string; display_name: string | null }) => [p.id, p.display_name]))
      return json({
        reschedules: (data ?? []).map((r: { simple_user_id: string | null }) => ({
          ...r,
          user_name: (r.simple_user_id && names.get(r.simple_user_id)) || null,
        })),
      })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error('manage-bookings error', e)
    return json({ error: 'Internal error' }, 500)
  }
})
