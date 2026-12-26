// Rules for moving a lesson to another time. Pure code with no imports: the manage-bookings
// edge function uses it to check and apply a move, and the schedule UI uses the same code to
// colour the time instantly and to build the suggestions list.
//
// All times are minutes since the Unix epoch (UTC). Slots are stored in the platform time zone
// (UTC+5), so convert with toInstant / fromInstant.

export const PLATFORM_OFFSET_MIN = 5 * 60

// Suggested times must start at least this long after "now".
export const MIN_NOTICE_MIN = 60

// The platform's own suggestions are at least this far from the lesson's current time.
export const OWN_TIME_GAP_MIN = 60

// The platform adds its own times until there are this many suggestions.
export const MIN_SUGGESTIONS = 3

// Step of the grid the platform's own times sit on.
export const OWN_TIME_STEP_MIN = 30

export const DEFAULT_WORK_START = '09:00'
export const DEFAULT_WORK_END = '21:00'

export type MoveRole = 'teacher' | 'student'

export type Interval = { start: number; end: number }

export type FreeSlot = Interval & { id: string }

export type MoveStatus = 'same' | 'free' | 'busy'

export type Suggestion = Interval & { slotId: string | null }

export function timeToMinutes(time: string): number {
  const [h = 0, m = 0] = time.slice(0, 5).split(':').map(Number)
  return h * 60 + m
}

export function minutesToTime(total: number): string {
  const m = ((total % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function toInstant(date: string, time: string, offsetMin = PLATFORM_OFFSET_MIN): number {
  const [y, mo, d] = date.split('-').map(Number)
  return Date.UTC(y, mo - 1, d) / 60000 + timeToMinutes(time) - offsetMin
}

export function fromInstant(instant: number, offsetMin = PLATFORM_OFFSET_MIN): { date: string; time: string } {
  const local = instant + offsetMin
  const dayStart = Math.floor(local / 1440) * 1440
  const date = new Date(dayStart * 60000).toISOString().slice(0, 10)
  return { date, time: minutesToTime(local - dayStart) }
}

// A slot's end is on the next day when it is not after its start (e.g. 23:30–00:30).
export function slotInterval(date: string, start: string, end: string, offsetMin = PLATFORM_OFFSET_MIN): Interval {
  const s = toInstant(date, start, offsetMin)
  let e = toInstant(date, end, offsetMin)
  if (e <= s) e += 1440
  return { start: s, end: e }
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end
}

function covers(outer: Interval, inner: Interval): boolean {
  return outer.start <= inner.start && outer.end >= inner.end
}

export type MoveCheck = {
  candidate: Interval
  original: Interval
  // Other lessons (slots with at least one student) that block the time.
  busy: Interval[]
  // The teacher's slots without students.
  freeSlots: FreeSlot[]
  role: MoveRole
  now: number
}

// Same: nothing changed. Busy: the past, another lesson, or (for a student) only part of a free
// slot. Free: the move is allowed.
export function moveStatus(check: MoveCheck): MoveStatus {
  const { candidate, original } = check
  if (candidate.start === original.start && candidate.end === original.end) return 'same'
  if (candidate.end <= candidate.start) return 'busy'
  if (candidate.start <= check.now) return 'busy'
  if (check.busy.some((b) => overlaps(candidate, b))) return 'busy'
  if (check.role === 'student') {
    const partial = check.freeSlots.some((s) => overlaps(candidate, s) && !covers(candidate, s))
    if (partial) return 'busy'
  }
  return 'free'
}

// Free slots that disappear when the lesson moves onto them (whole or in part).
export function slotsReplacedBy(candidate: Interval, freeSlots: FreeSlot[]): FreeSlot[] {
  return freeSlots.filter((s) => overlaps(candidate, s))
}

export type SuggestionInput = {
  // The day shown in the suggestions window, in the viewer's time zone.
  dayStart: number
  dayEnd: number
  original: Interval
  busy: Interval[]
  freeSlots: FreeSlot[]
  role: MoveRole
  now: number
  // The teacher's working range: minutes of the day in the platform time zone. The end is earlier
  // than the start when the range goes over midnight there (a teacher in another zone).
  workStart: number
  workEnd: number
}

function insideWorkRange(input: SuggestionInput, c: Interval): boolean {
  const local = c.start + PLATFORM_OFFSET_MIN
  const minuteOfDay = ((local % 1440) + 1440) % 1440
  const overMidnight = input.workEnd <= input.workStart
  const start = overMidnight && minuteOfDay < input.workStart ? minuteOfDay + 1440 : minuteOfDay
  const workEnd = overMidnight ? input.workEnd + 1440 : input.workEnd
  return start >= input.workStart && start + (c.end - c.start) <= workEnd
}

function okForSuggestion(input: SuggestionInput, candidate: Interval, slotId: string | null): boolean {
  if (candidate.start < input.now + MIN_NOTICE_MIN) return false
  if (candidate.start === input.original.start && candidate.end === input.original.end) return false
  // The platform's own time never lands on a free slot: the slot is offered instead.
  const freeSlots = slotId ? input.freeSlots.filter((s) => s.id !== slotId) : input.freeSlots
  if (!slotId && freeSlots.some((s) => overlaps(candidate, s))) return false
  return (
    moveStatus({
      candidate,
      original: input.original,
      busy: input.busy,
      freeSlots,
      role: input.role,
      now: input.now,
    }) === 'free'
  )
}

// The teacher's free slots on the day, plus (when there are fewer than three) the platform's
// own times: at least an hour from the lesson's current time, earlier and later, inside the
// working range. Sorted by time.
export function buildSuggestions(input: SuggestionInput): Suggestion[] {
  const slots: Suggestion[] = input.freeSlots
    .filter((s) => s.start >= input.dayStart && s.start < input.dayEnd)
    .filter((s) => okForSuggestion(input, { start: s.start, end: s.end }, s.id))
    .map((s) => ({ start: s.start, end: s.end, slotId: s.id }))
    .sort((a, b) => a.start - b.start)

  if (slots.length >= MIN_SUGGESTIONS) return slots

  const duration = input.original.end - input.original.start
  const taken = [...slots]
  const candidates: Interval[] = []
  for (let start = input.dayStart; start < input.dayEnd; start += OWN_TIME_STEP_MIN) {
    const candidate = { start, end: start + duration }
    if (!insideWorkRange(input, candidate)) continue
    if (Math.abs(start - input.original.start) < OWN_TIME_GAP_MIN) continue
    if (!okForSuggestion(input, candidate, null)) continue
    candidates.push(candidate)
  }

  // Anchor: the lesson's time of day on the shown day.
  const anchor = input.dayStart + ((((input.original.start - input.dayStart) % 1440) + 1440) % 1440)
  const later = candidates.filter((c) => c.start >= anchor).sort((a, b) => a.start - b.start)
  const earlier = candidates.filter((c) => c.start < anchor).sort((a, b) => b.start - a.start)

  const own: Suggestion[] = []
  const need = MIN_SUGGESTIONS - slots.length
  const fits = (c: Interval) => !taken.some((t) => overlaps(t, c)) && !own.some((t) => overlaps(t, c))
  // Alternate later / earlier so both sides are shown when both exist.
  let li = 0
  let ei = 0
  let turnLater = true
  while (own.length < need && (li < later.length || ei < earlier.length)) {
    const pickLater: boolean = (turnLater && li < later.length) || ei >= earlier.length
    const c = pickLater ? later[li++] : earlier[ei++]
    if (fits(c)) {
      own.push({ start: c.start, end: c.end, slotId: null })
      turnLater = !pickLater
    }
  }

  return [...slots, ...own].sort((a, b) => a.start - b.start)
}
