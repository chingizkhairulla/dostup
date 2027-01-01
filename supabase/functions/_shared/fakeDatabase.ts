export type Row = Record<string, unknown>
export type Tables = Record<string, Row[]>
type Handler = (req: Request) => Promise<Response>

const EXPIRES = '2099-01-01T00:00:00Z'
const PARAMS = ['select', 'order', 'limit', 'offset', 'columns']

export function scheduleTables(): Tables {
  const product = (id: string, creator_account_id: string) => ({
    id, title: `Product ${id}`, creator_account_id, creator_id: null, archived_at: null,
  })
  const schedule = (id: string, product_id: string, teacher_id: string | null) => ({
    id, product_id, teacher_id, title: id, event_type: 'individual', product: { title: `Product ${product_id}`, creator_account_id: product_id },
  })
  const slot = (id: string, scheduleRow: Row) => ({
    id, schedule_id: scheduleRow.id, date: '2098-05-01', start_time: '10:00:00', end_time: '11:00:00', schedule: scheduleRow,
  })
  const booking = (id: string, slotRow: Row, buyer_profile_id: string) => ({
    id, time_slot_id: slotRow.id, schedule_id: slotRow.schedule_id, buyer_profile_id, simple_user_id: null,
    status: 'confirmed', time_slot: { ...slotRow }, schedule: slotRow.schedule,
  })
  const request = (id: string, bookingRow: Row, requested_by: string) => ({
    id, booking_id: bookingRow.id, schedule_id: bookingRow.schedule_id, simple_user_id: bookingRow.buyer_profile_id,
    product_id: (bookingRow.schedule as Row).product_id, requested_by, status: 'pending', new_date: '2098-05-02', new_time: '12:00:00',
  })
  const schedules = [
    schedule('schedule-a', 'a', null),
    schedule('schedule-b', 'b', null),
    schedule('schedule-teacher', 'a', 'teacher'),
  ]
  const slots = [slot('slot-a', schedules[0]), slot('slot-b', schedules[1]), slot('slot-teacher', schedules[2])]
  const bookings = [
    booking('booking-ann', slots[0], 'ann'),
    booking('booking-bob', slots[0], 'bob'),
    booking('booking-b', slots[1], 'eve'),
  ]
  return {
    creator_sessions: [
      { token: 'seller-a', creator_name: 'a', profile_id: null, expires_at: EXPIRES },
      { token: 'seller-b', creator_name: 'b', profile_id: null, expires_at: EXPIRES },
      ...['ann', 'bob', 'eve', 'teacher'].map((id) => ({ token: id, creator_name: null, profile_id: id, expires_at: EXPIRES })),
    ],
    creator_accounts: [{ id: 'a', login: 'a' }, { id: 'b', login: 'b' }],
    profiles: ['ann', 'bob', 'eve', 'teacher'].map((id) => ({ id, type: 'buyer', display_name: `Name ${id}` })),
    product_teachers: [{ id: 'link', product_id: 'a', teacher_name: 'Name teacher', profile_id: 'teacher', product: product('a', 'a') }],
    products: [product('a', 'a'), product('b', 'b')],
    simple_purchases: [['ann', 'a'], ['bob', 'a'], ['eve', 'b']].map(([buyer_profile_id, product_id]) => ({
      product_id, buyer_profile_id, status: 'completed', is_trial: false, trial_ends_at: null, access_expires_at: null,
    })),
    schedules,
    time_slots: slots,
    simple_bookings: bookings,
    reschedule_requests: [request('from-student', bookings[0], 'student'), request('from-seller', bookings[1], 'creator')],
    booking_reschedules: [],
    booking_cancellations: [],
  }
}

function matches(row: Row, column: string, filter: string): boolean {
  const value = row[column] ?? null
  if (filter.startsWith('eq.')) return String(value) === filter.slice(3)
  if (filter.startsWith('ilike.')) return String(value).toLowerCase() === filter.slice(6).toLowerCase()
  if (filter === 'is.null') return value === null
  if (filter.startsWith('gt.')) return value !== null && String(value) > filter.slice(3)
  if (filter.startsWith('lte.')) return value !== null && String(value) <= filter.slice(4)
  if (filter.startsWith('lt.')) return value !== null && Number(value) < Number(filter.slice(3))
  if (filter.startsWith('in.(')) {
    return filter.slice(4, -1).split(',').map((item) => item.replaceAll('"', '')).includes(String(value))
  }
  return true
}

async function answer(tables: Tables, req: Request): Promise<Response> {
  const url = new URL(req.url)
  if (url.pathname.startsWith('/storage/')) return Response.json({ Key: url.pathname })
  if (url.pathname === '/auth/v1/user') return Response.json(tables.auth_users[0])
  const table = url.pathname.split('/').pop() ?? ''
  // The booking function in the database: a free, available slot gets a confirmed booking.
  if (table === 'create_buyer_slot_booking') {
    const { p_buyer_id, p_schedule_id, p_slot_id } = await req.json()
    const slot = (tables.time_slots ?? []).find((row) => row.id === p_slot_id)
    const taken = (tables.simple_bookings ?? []).some((row) => row.time_slot_id === p_slot_id && row.status === 'confirmed')
    if (!slot || slot.is_available === false || taken) return Response.json({ booking: null, code: 'slot_taken' })
    const booking = {
      id: crypto.randomUUID(), time_slot_id: p_slot_id, schedule_id: p_schedule_id, buyer_profile_id: p_buyer_id,
      simple_user_id: null, status: 'confirmed', created_at: new Date().toISOString(),
      time_slots: { date: slot.date, start_time: slot.start_time, end_time: slot.end_time },
    }
    ;(tables.simple_bookings ??= []).push(booking)
    return Response.json({ booking })
  }
  const stored = tables[table] ??= []
  const filters = [...url.searchParams].filter(([column]) => !PARAMS.includes(column) && !column.includes('.'))
  let rows = stored.filter((row) => filters.every(([column, filter]) => matches(row, column, filter)))
  if (req.method === 'POST') {
    const body = await req.json()
    rows = (Array.isArray(body) ? body : [body]).map((row) => ({ id: crypto.randomUUID(), ...row }))
    stored.push(...rows)
  }
  if (req.method === 'PATCH') {
    const updates = await req.json()
    rows.forEach((row) => Object.assign(row, updates))
  }
  if (req.method === 'DELETE') tables[table] = stored.filter((row) => !rows.includes(row))
  if (req.method === 'HEAD') return new Response(null, { headers: { 'content-range': `*/${rows.length}` } })
  const single = req.headers.get('accept')?.includes('vnd.pgrst.object')
  return Response.json(single ? rows[0] ?? null : rows)
}

export async function loadFunction(load: () => Promise<unknown>) {
  Deno.env.set('SUPABASE_URL', 'http://localhost')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test')
  const { serve } = Deno
  let handler: Handler = () => Promise.reject(new Error('No handler'))
  Deno.serve = ((callback: Handler) => { handler = callback }) as unknown as typeof Deno.serve
  try {
    await load()
  } finally {
    Deno.serve = serve
  }

  return async (tables: Tables, who: string, body: Row | FormData) => {
    const { fetch } = globalThis
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => answer(tables, new Request(input, init))) as typeof fetch
    const session = who.startsWith('seller-') ? { creatorToken: who, creatorName: who.slice(7) } : { sessionToken: who }
    try {
      const response = await handler(new Request('http://localhost', {
        method: 'POST',
        headers: who === 'service' ? { Authorization: 'Bearer test' } : {},
        body: body instanceof FormData ? body : JSON.stringify({ ...session, ...body }),
      }))
      return { status: response.status, data: await response.json() }
    } finally {
      globalThis.fetch = fetch
    }
  }
}

export function expectEqual(actual: unknown, expected: unknown, message: string) {
  const [got, wanted] = [JSON.stringify(actual), JSON.stringify(expected)]
  if (got !== wanted) throw new Error(`${message}: expected ${wanted}, got ${got}`)
}
