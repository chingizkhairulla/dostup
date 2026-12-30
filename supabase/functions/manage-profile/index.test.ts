import { expectEqual } from '../_shared/fakeDatabase.ts'
import { buyerProductAccess } from '../_shared/subscription.ts'
import { slotMoment } from '../_shared/trial.ts'
import {
  buyerDeleteStatus,
  formatDeletedBuyerName,
} from './buyerDelete.ts'

type Row = Record<string, unknown>
type Tables = Record<string, Row[]>
type Handler = (req: Request) => Promise<Response>

const AUTH_1 = '00000000-0000-4000-8000-000000000001'
const AUTH_2 = '00000000-0000-4000-8000-000000000002'
const FUTURE_ISO = '2099-06-01T00:00:00.000Z'
const PAST_ISO = '2020-01-01T00:00:00.000Z'
const EXPIRES_ISO = '2099-01-01T00:00:00.000Z'
const PARAMS = ['select', 'order', 'limit', 'offset', 'columns', 'on_conflict']

function likeToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/%/g, '.*')
    .replace(/_/g, '.')
  return new RegExp(`^${escaped}$`, 'i')
}

function matches(row: Row, column: string, filter: string): boolean {
  const value = row[column] ?? null
  if (filter.startsWith('eq.')) return value !== null && String(value) === filter.slice(3)
  if (filter.startsWith('neq.')) return value === null || String(value) !== filter.slice(4)
  if (filter.startsWith('ilike.')) {
    return value !== null && likeToRegex(filter.slice(6)).test(String(value))
  }
  if (filter === 'is.null') return value === null
  if (filter === 'not.is.null') return value !== null
  if (filter.startsWith('gt.')) return value !== null && String(value) > filter.slice(3)
  if (filter.startsWith('gte.')) return value !== null && String(value) >= filter.slice(3)
  if (filter.startsWith('lt.')) return value !== null && String(value) < filter.slice(3)
  if (filter.startsWith('lte.')) return value !== null && String(value) <= filter.slice(4)
  if (filter.startsWith('in.(')) {
    const items = filter.slice(4, -1).split(',').map((item) => item.replaceAll('"', ''))
    return value !== null && items.includes(String(value))
  }
  return true
}

function runDeleteBuyerRpc(tables: Tables, profileId: string): { data: unknown; error: { message: string } | null } {
  const profiles = tables.profiles ??= []
  const profile = profiles.find((p) => p.id === profileId)
  if (!profile) return { data: null, error: { message: 'profile_not_found' } }
  if (profile.type !== 'buyer') return { data: null, error: { message: 'not_buyer_profile' } }
  if ((tables.product_teachers ?? []).some((pt) => pt.profile_id === profileId)) {
    return { data: null, error: { message: 'teacher_profile' } }
  }

  const now = new Date()
  const authUserId = (profile.auth_user_id as string | null) ?? null
  const nicknameRow = authUserId
    ? (tables.nicknames ?? []).find((n) => n.auth_user_id === authUserId)
    : undefined
  const nickname = (nicknameRow?.nickname as string | null) ?? null
  const fullName = [profile.first_name, profile.last_name]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .trim()
  const studentName = (typeof profile.display_name === 'string' && profile.display_name.trim())
    || fullName
    || (nickname && nickname.trim())
    || 'Ученик'

  const slotsById = new Map((tables.time_slots ?? []).map((s) => [String(s.id), s]))
  const schedulesById = new Map((tables.schedules ?? []).map((s) => [String(s.id), s]))
  const productsById = new Map((tables.products ?? []).map((p) => [String(p.id), p]))

  const buyerBookings = (tables.simple_bookings ?? []).filter((b) =>
    String(b.buyer_profile_id ?? b.simple_user_id ?? '') === profileId
  )
  const futureBookings = buyerBookings.filter((b) => {
    const slot = slotsById.get(String(b.time_slot_id))
    if (!slot) return false
    return slotMoment(String(slot.date), String(slot.start_time)).getTime() > now.getTime()
  })

  const futureLessonProducts = new Set<string>()
  for (const b of futureBookings) {
    const sch = schedulesById.get(String(b.schedule_id))
    if (sch?.product_id) futureLessonProducts.add(String(sch.product_id))
  }

  const sellerProductIds = new Set<string>([...futureLessonProducts])
  for (const sp of tables.simple_purchases ?? []) {
    if (String(sp.buyer_profile_id ?? sp.simple_user_id ?? '') === profileId && sp.status === 'completed') {
      sellerProductIds.add(String(sp.product_id))
    }
  }
  for (const sub of tables.subscriptions ?? []) {
    if (String(sub.buyer_profile_id ?? '') === profileId) {
      sellerProductIds.add(String(sub.product_id))
    }
  }

  const affectedProductIds = new Set<string>([...sellerProductIds])
  for (const app of tables.product_applications ?? []) {
    if (String(app.buyer_profile_id ?? '') === profileId && app.status === 'allowed') {
      affectedProductIds.add(String(app.product_id))
    }
  }

  const sortedProductIds = [...affectedProductIds].sort()
  const sellerMap = new Map<string, { product_ids: Set<string>; has_future_lessons: boolean }>()
  for (const pid of [...sellerProductIds].sort()) {
    const prod = productsById.get(pid)
    const creatorAccountId = prod?.creator_account_id ? String(prod.creator_account_id) : null
    if (!creatorAccountId) continue
    const entry = sellerMap.get(creatorAccountId) ?? { product_ids: new Set<string>(), has_future_lessons: false }
    entry.product_ids.add(pid)
    if (futureLessonProducts.has(pid)) entry.has_future_lessons = true
    sellerMap.set(creatorAccountId, entry)
  }
  const sellers = [...sellerMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([creator_account_id, info]) => ({
      creator_account_id,
      product_ids: [...info.product_ids].sort(),
      has_future_lessons: info.has_future_lessons,
    }))

  const nowIso = now.toISOString()
  for (const sp of tables.simple_purchases ?? []) {
    if (String(sp.buyer_profile_id ?? sp.simple_user_id ?? '') !== profileId) continue
    if (sp.status === 'completed' || sp.status === 'revoked') {
      sp.deleted_buyer_first_name = profile.first_name ?? null
      sp.deleted_buyer_last_name = profile.last_name ?? null
      sp.deleted_buyer_nickname = nickname
      sp.buyer_deleted_at = nowIso
      sp.status = 'revoked'
    }
  }
  tables.simple_purchases = (tables.simple_purchases ?? []).filter((sp) =>
    !(String(sp.buyer_profile_id ?? sp.simple_user_id ?? '') === profileId && sp.status === 'pending')
  )

  const cancellations = tables.booking_cancellations ??= []
  const futureIds = new Set<string>()
  for (const b of futureBookings) {
    const slot = slotsById.get(String(b.time_slot_id))!
    const sch = schedulesById.get(String(b.schedule_id))!
    const prod = productsById.get(String(sch.product_id))
    const bookingId = String(b.id)
    futureIds.add(bookingId)
    cancellations.push({
      id: crypto.randomUUID(),
      booking_id: bookingId,
      user_name: studentName,
      simple_user_id: b.buyer_profile_id ?? b.simple_user_id ?? null,
      product_title: String(prod?.title ?? ''),
      product_id: String(sch.product_id),
      schedule_id: String(b.schedule_id),
      schedule_title: String(sch.title ?? ''),
      slot_date: String(slot.date),
      slot_time: String(slot.start_time),
      cancelled_by: 'student',
      cancellation_reasons: [],
      cancellation_comment: null,
      buyer_deleted: true,
    })
  }
  if (futureIds.size > 0) {
    tables.reschedule_requests = (tables.reschedule_requests ?? []).filter((r) => !futureIds.has(String(r.booking_id)))
    tables.simple_bookings = (tables.simple_bookings ?? []).filter((b) => !futureIds.has(String(b.id)))
  }

  tables.booking_reminders = (tables.booking_reminders ?? []).filter((r) =>
    !(r.simple_user_id === profileId && r.target_role === 'student' && (r.sent_at === null || r.sent_at === undefined))
  )
  tables.creator_sessions = (tables.creator_sessions ?? []).filter((s) =>
    s.profile_id !== profileId && s.creator_name !== `buyer:${profileId}`
  )
  tables.push_tokens = (tables.push_tokens ?? []).filter((t) => t.user_id !== profileId)
  tables.notification_preferences = (tables.notification_preferences ?? []).filter((np) => np.user_id !== profileId)
  tables.material_bookmarks = (tables.material_bookmarks ?? []).filter((mb) =>
    !(mb.user_type === 'student' && mb.user_ref === profileId)
  )
  tables.material_unlocks = (tables.material_unlocks ?? []).filter((mu) =>
    mu.simple_user_id !== profileId && mu.buyer_profile_id !== profileId
  )

  tables.subscriptions = (tables.subscriptions ?? []).filter((s) => s.buyer_profile_id !== profileId)
  const removedThreadIds = new Set(
    (tables.direct_threads ?? []).filter((t) => t.buyer_profile_id === profileId).map((t) => String(t.id)),
  )
  tables.direct_threads = (tables.direct_threads ?? []).filter((t) => t.buyer_profile_id !== profileId)
  tables.direct_messages = (tables.direct_messages ?? []).filter((m) => !removedThreadIds.has(String(m.thread_id)))
  tables.app_notifications = (tables.app_notifications ?? []).filter((n) => n.buyer_profile_id !== profileId)
  tables.subscription_price_notifications = (tables.subscription_price_notifications ?? []).filter((n) =>
    n.buyer_profile_id !== profileId
  )
  tables.product_trials = (tables.product_trials ?? []).filter((t) => t.buyer_profile_id !== profileId)
  tables.product_reviews = (tables.product_reviews ?? []).filter((r) => r.buyer_profile_id !== profileId)
  tables.product_applications = (tables.product_applications ?? []).filter((a) => a.buyer_profile_id !== profileId)
  tables.trial_lesson_checks = (tables.trial_lesson_checks ?? []).filter((c) => c.buyer_profile_id !== profileId)

  for (const sp of tables.simple_purchases ?? []) {
    if (sp.buyer_profile_id === profileId) sp.buyer_profile_id = null
  }
  for (const b of tables.simple_bookings ?? []) {
    if (b.buyer_profile_id === profileId) b.buyer_profile_id = null
  }

  tables.profiles = profiles.filter((p) => p.id !== profileId)
  if (authUserId && !tables.profiles.some((p) => p.auth_user_id === authUserId)) {
    tables.nicknames = (tables.nicknames ?? []).filter((n) => n.auth_user_id !== authUserId)
  }

  return {
    data: {
      product_ids: sortedProductIds,
      sellers,
      buyer: {
        first_name: profile.first_name ?? null,
        last_name: profile.last_name ?? null,
        nickname,
      },
    },
    error: null,
  }
}

async function answer(tables: Tables, req: Request, pushPayloads?: Row[], options?: { failNotifications?: boolean; failPush?: boolean; failRpc?: boolean }): Promise<Response> {
  const url = new URL(req.url)
  if (url.pathname.startsWith('/functions/v1/')) {
    if (options?.failPush) return Response.json({ error: 'push down' }, { status: 500 })
    if (pushPayloads && url.pathname.endsWith('/send-push-notification')) {
      pushPayloads.push(await req.json() as Row)
    }
    return Response.json({ ok: true })
  }
  if (url.pathname === '/auth/v1/user') {
    const auth = req.headers.get('authorization') ?? ''
    const userId = auth.startsWith('Bearer jwt-') ? auth.slice(11) : null
    const user = (tables.auth_users ?? []).find((u) => u.id === userId)
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    return Response.json({ user })
  }
  if (url.pathname.startsWith('/auth/v1/admin/users/')) {
    const userId = url.pathname.split('/').pop() ?? ''
    const user = (tables.auth_users ?? []).find((u) => u.id === userId)
    if (!user) return Response.json({ error: 'Not found' }, { status: 404 })
    return Response.json({ user })
  }
  if (url.pathname === '/rest/v1/rpc/delete_buyer_profile') {
    if (options?.failRpc) return Response.json({ message: 'forced_failure' }, { status: 500 })
    const body = await req.json() as { p_profile_id: string }
    const result = runDeleteBuyerRpc(tables, body.p_profile_id)
    if (result.error) return Response.json({ message: result.error.message }, { status: 400 })
    return Response.json(result.data)
  }

  const table = url.pathname.split('/').pop() ?? ''
  if (options?.failNotifications && req.method === 'POST' && table === 'app_notifications') {
    return Response.json({ message: 'insert failed' }, { status: 500 })
  }
  const stored = tables[table] ??= []
  const filters = [...url.searchParams].filter(([column]) => !PARAMS.includes(column) && !column.includes('.'))
  let rows = stored.filter((row) => filters.every(([column, filter]) => matches(row, column, filter)))

  const order = url.searchParams.get('order')
  if (order) {
    const [col, dir] = order.split('.')
    const factor = dir === 'desc' ? -1 : 1
    rows = [...rows].sort((a, b) => String(a[col] ?? '').localeCompare(String(b[col] ?? '')) * factor)
  }

  const limit = url.searchParams.get('limit')
  if (limit) rows = rows.slice(0, Number(limit))

  if (req.method === 'POST') {
    const body = await req.json()
    const items = Array.isArray(body) ? body : [body]
    rows = items.map((row) => ({ id: crypto.randomUUID(), ...row }))
    stored.push(...rows)
  }
  if (req.method === 'PATCH') {
    const updates = await req.json()
    rows.forEach((row) => Object.assign(row, updates))
  }
  if (req.method === 'DELETE') {
    const toRemove = new Set(rows)
    tables[table] = stored.filter((row) => !toRemove.has(row))
  }
  if (req.method === 'HEAD') {
    return new Response(null, { headers: { 'content-range': `*/${rows.length}` } })
  }

  const single = req.headers.get('accept')?.includes('vnd.pgrst.object')
  return Response.json(single ? rows[0] ?? null : rows)
}

async function loadManageProfile() {
  Deno.env.set('SUPABASE_URL', 'http://localhost')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test')
  const { serve } = Deno
  let handler: Handler = () => Promise.reject(new Error('No handler'))
  Deno.serve = ((callback: Handler) => { handler = callback }) as unknown as typeof Deno.serve
  try {
    await import('./index.ts')
  } finally {
    Deno.serve = serve
  }
  return async (tables: Tables, token: string, body: Row, options?: { pushPayloads?: Row[]; failNotifications?: boolean; failPush?: boolean; failRpc?: boolean }) => {
    const { fetch } = globalThis
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
      answer(tables, new Request(input, init), options?.pushPayloads, options)) as typeof fetch
    try {
      const response = await handler(new Request('http://localhost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, ...body }),
      }))
      return { status: response.status, data: await response.json() }
    } finally {
      globalThis.fetch = fetch
    }
  }
}

function makeFakeSupabase(tables: Tables) {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = []
      const execute = () =>
        (tables[table] ?? []).filter((row) => filters.every(([col, val]) => row[col] === val))
      const builder = {
        select() {
          return builder
        },
        eq(col: string, val: unknown) {
          filters.push([col, val])
          return builder
        },
        in(col: string, vals: unknown[]) {
          filters.push([col, vals])
          return {
            then(
              onfulfilled?: (value: { data: Row[]; error: null }) => unknown,
              onrejected?: (reason: unknown) => unknown,
            ) {
              const rows = (tables[table] ?? []).filter((row) =>
                filters.every(([c, v]) => Array.isArray(v) ? v.includes(row[c]) : row[c] === v)
              )
              return Promise.resolve({ data: rows, error: null as null }).then(onfulfilled, onrejected)
            },
          }
        },
        maybeSingle() {
          return Promise.resolve({ data: execute()[0] ?? null, error: null })
        },
        then(
          onfulfilled?: (value: { data: Row[]; error: null }) => unknown,
          onrejected?: (reason: unknown) => unknown,
        ) {
          return Promise.resolve({ data: execute(), error: null as null }).then(onfulfilled, onrejected)
        },
      }
      return builder
    },
  } as unknown as Parameters<typeof buyerProductAccess>[0]
}

const call = await loadManageProfile()

function baseTables(): Tables {
  return {
    auth_users: [
      { id: AUTH_1, email: 'buyer@example.com' },
      { id: AUTH_2, email: 'other@example.com' },
    ],
    nicknames: [
      { auth_user_id: AUTH_1, nickname: 'ali_buyer' },
      { auth_user_id: AUTH_2, nickname: 'other_user' },
    ],
    profiles: [
      {
        id: 'buyer-1',
        auth_user_id: AUTH_1,
        type: 'buyer',
        first_name: 'Али',
        last_name: 'Каримов',
        display_name: 'Али Каримов',
        handle: null,
        avatar_url: null,
        bio: null,
        last_used_at: '2026-12-20T10:00:00.000Z',
        created_at: '2026-12-01T10:00:00.000Z',
      },
      {
        id: 'buyer-2',
        auth_user_id: AUTH_2,
        type: 'buyer',
        first_name: 'Другой',
        last_name: 'Человек',
        display_name: 'Другой Человек',
        handle: null,
        avatar_url: null,
        bio: null,
        last_used_at: '2026-12-20T10:00:00.000Z',
        created_at: '2026-12-02T10:00:00.000Z',
      },
    ],
    creator_sessions: [
      { token: 'tok-buyer-1', creator_name: 'buyer:buyer-1', profile_id: 'buyer-1', expires_at: EXPIRES_ISO },
      { token: 'tok-buyer-2', creator_name: 'buyer:buyer-2', profile_id: 'buyer-2', expires_at: EXPIRES_ISO },
    ],
    creator_accounts: [
      {
        id: 'acc-seller',
        login: 'seller_login',
        display_name: 'Школа',
        account_type: 'course_creator',
        is_blocked: false,
        email: 'seller@example.com',
        auth_user_id: 'auth-seller',
        profile_id: 'seller-profile',
      },
    ],
    products: [],
    simple_purchases: [],
    subscriptions: [],
    schedules: [],
    time_slots: [],
    simple_bookings: [],
    booking_cancellations: [],
    reschedule_requests: [],
    product_teachers: [],
    product_applications: [],
    app_notifications: [],
    push_tokens: [
      { id: 'pt-1', user_id: 'buyer-1', fcm_token: 'fcm-1', user_role: 'student' },
      { id: 'pt-2', user_id: 'buyer-2', fcm_token: 'fcm-2', user_role: 'student' },
    ],
    material_bookmarks: [
      { id: 'mb-1', material_id: 'm1', user_type: 'student', user_ref: 'buyer-1' },
      { id: 'mb-2', material_id: 'm1', user_type: 'student', user_ref: 'buyer-2' },
    ],
    material_unlocks: [],
    notification_preferences: [
      { id: 'np-1', user_id: 'buyer-1', reminder_24h: true },
    ],
    direct_threads: [
      { id: 'th-1', buyer_profile_id: 'buyer-1', creator_account_id: 'acc-seller' },
    ],
    direct_messages: [
      { id: 'dm-1', thread_id: 'th-1', sender: 'buyer', text: 'Привет' },
    ],
    subscription_price_notifications: [
      { id: 'spn-1', buyer_profile_id: 'buyer-1', product_id: 'p-mem', price: 5000 },
    ],
    product_trials: [],
    product_reviews: [],
    trial_lesson_checks: [],
  }
}

Deno.test('delete_profile_status returns only active purchases with mapped access types', async () => {
  const tables = baseTables()
  tables.products = [
    { id: 'p-trial', title: 'Пробный курс', creator_account_id: 'acc-seller', categories: { slug: 'courses' }, payment_type: 'one_time', billing_period: null, pricing_options: [] },
    { id: 'p-free', title: 'Бесплатный гайд', creator_account_id: 'acc-seller', categories: { slug: 'guides' }, payment_type: 'one_time', billing_period: null, pricing_options: [] },
    { id: 'p-sub', title: 'Абонемент', creator_account_id: 'acc-seller', categories: { slug: 'memberships' }, payment_type: 'recurring', billing_period: 'month', pricing_options: [] },
    { id: 'p-rec', title: 'Курс по периоду', creator_account_id: 'acc-seller', categories: { slug: 'courses' }, payment_type: 'recurring', recurring_interval: '1m', billing_period: null, pricing_options: [] },
    { id: 'p-until', title: 'Доступ со сроком', creator_account_id: 'acc-seller', categories: { slug: 'courses' }, payment_type: 'one_time', billing_period: null, pricing_options: [] },
    { id: 'p-forever', title: 'Курс навсегда', creator_account_id: 'acc-seller', categories: { slug: 'courses' }, payment_type: 'one_time', billing_period: null, pricing_options: [] },
    { id: 'p-sub-exp', title: 'Просроченный абонемент', creator_account_id: 'acc-seller', categories: { slug: 'memberships' }, payment_type: 'recurring', billing_period: 'month', pricing_options: [] },
    { id: 'p-trial-exp', title: 'Старый пробный', creator_account_id: 'acc-seller', categories: { slug: 'courses' }, payment_type: 'one_time', billing_period: null, pricing_options: [] },
    { id: 'p-until-exp', title: 'Истекший курс', creator_account_id: 'acc-seller', categories: { slug: 'courses' }, payment_type: 'one_time', billing_period: null, pricing_options: [] },
    { id: 'p-revoked', title: 'Отозванный', creator_account_id: 'acc-seller', categories: { slug: 'courses' }, payment_type: 'one_time', billing_period: null, pricing_options: [] },
    { id: 'p-pending', title: 'Ожидает оплаты', creator_account_id: 'acc-seller', categories: { slug: 'courses' }, payment_type: 'one_time', billing_period: null, pricing_options: [] },
  ]
  tables.simple_purchases = [
    { id: 'sp-trial', product_id: 'p-trial', buyer_profile_id: 'buyer-1', status: 'completed', amount: 0, is_trial: true, trial_ends_at: FUTURE_ISO, access_expires_at: null, created_at: '2026-12-01T00:00:00Z' },
    { id: 'sp-free', product_id: 'p-free', buyer_profile_id: 'buyer-1', status: 'completed', amount: 0, is_trial: false, trial_ends_at: null, access_expires_at: null, created_at: '2026-12-02T00:00:00Z' },
    { id: 'sp-sub', product_id: 'p-sub', buyer_profile_id: 'buyer-1', status: 'completed', amount: 5000, is_trial: false, trial_ends_at: null, access_expires_at: null, created_at: '2026-12-03T00:00:00Z' },
    { id: 'sp-rec', product_id: 'p-rec', buyer_profile_id: 'buyer-1', status: 'completed', amount: 7000, is_trial: false, trial_ends_at: null, access_expires_at: FUTURE_ISO, pricing_payment_type: 'recurring', created_at: '2026-12-04T00:00:00Z' },
    { id: 'sp-until', product_id: 'p-until', buyer_profile_id: 'buyer-1', status: 'completed', amount: 9000, is_trial: false, trial_ends_at: null, access_expires_at: FUTURE_ISO, pricing_payment_type: 'one_time', created_at: '2026-12-05T00:00:00Z' },
    { id: 'sp-forever', product_id: 'p-forever', buyer_profile_id: 'buyer-1', status: 'completed', amount: 12000, is_trial: false, trial_ends_at: null, access_expires_at: null, pricing_payment_type: 'one_time', created_at: '2026-12-06T00:00:00Z' },
    { id: 'sp-sub-exp', product_id: 'p-sub-exp', buyer_profile_id: 'buyer-1', status: 'completed', amount: 5000, is_trial: false, trial_ends_at: null, access_expires_at: null, created_at: '2026-12-07T00:00:00Z' },
    { id: 'sp-trial-exp', product_id: 'p-trial-exp', buyer_profile_id: 'buyer-1', status: 'completed', amount: 0, is_trial: true, trial_ends_at: PAST_ISO, access_expires_at: null, created_at: '2026-12-08T00:00:00Z' },
    { id: 'sp-until-exp', product_id: 'p-until-exp', buyer_profile_id: 'buyer-1', status: 'completed', amount: 4000, is_trial: false, trial_ends_at: null, access_expires_at: PAST_ISO, pricing_payment_type: 'one_time', created_at: '2026-12-09T00:00:00Z' },
    { id: 'sp-revoked', product_id: 'p-revoked', buyer_profile_id: 'buyer-1', status: 'revoked', amount: 4000, is_trial: false, trial_ends_at: null, access_expires_at: null, created_at: '2026-12-10T00:00:00Z' },
    { id: 'sp-pending', product_id: 'p-pending', buyer_profile_id: 'buyer-1', status: 'pending', amount: 4000, is_trial: false, trial_ends_at: null, access_expires_at: null, created_at: '2026-12-11T00:00:00Z' },
  ]
  tables.subscriptions = [
    { id: 'sub-1', product_id: 'p-sub', buyer_profile_id: 'buyer-1', status: 'active', current_period_end: FUTURE_ISO, price: 5000 },
    { id: 'sub-2', product_id: 'p-sub-exp', buyer_profile_id: 'buyer-1', status: 'active', current_period_end: PAST_ISO, price: 5000 },
  ]

  const res = await call(tables, 'tok-buyer-1', { action: 'delete_profile_status', profileId: 'buyer-1' })
  expectEqual(res.status, 200, 'status code')
  const byId = new Map((res.data.purchases as Row[]).map((p) => [String(p.id), p]))
  expectEqual(byId.size, 6, 'active purchases count')
  expectEqual(byId.get('sp-trial'), { id: 'sp-trial', title: 'Пробный курс', access: 'trial', date: FUTURE_ISO }, 'trial')
  expectEqual(byId.get('sp-free'), { id: 'sp-free', title: 'Бесплатный гайд', access: 'free', date: null }, 'free')
  expectEqual(byId.get('sp-sub'), { id: 'sp-sub', title: 'Абонемент', access: 'paid_until', date: FUTURE_ISO }, 'subscription')
  expectEqual(byId.get('sp-rec'), { id: 'sp-rec', title: 'Курс по периоду', access: 'paid_until', date: FUTURE_ISO }, 'recurring')
  expectEqual(byId.get('sp-until'), { id: 'sp-until', title: 'Доступ со сроком', access: 'until', date: FUTURE_ISO }, 'until')
  expectEqual(byId.get('sp-forever'), { id: 'sp-forever', title: 'Курс навсегда', access: 'forever', date: null }, 'forever')
})

Deno.test('delete_profile_status returns empty purchases when none are active', async () => {
  const tables = baseTables()
  const res = await call(tables, 'tok-buyer-1', { action: 'delete_profile_status', profileId: 'buyer-1' })
  expectEqual(res.status, 200, 'status code')
  expectEqual(res.data, { purchases: [] }, 'empty list')
})

Deno.test('delete_profile with active purchases saves snapshot, revokes, deletes pending, and releases seats', async () => {
  const tables = baseTables()
  tables.products = [
    {
      id: 'p-1',
      title: 'Курс 1',
      creator_account_id: 'acc-seller',
      categories: { slug: 'courses' },
      max_buyers: 1,
      sales_closed: false,
      trial_mode: 'period',
      trial_days: 7,
      waitlist_auto_open: true,
      waitlist_pay_days: 5,
    },
  ]
  tables.simple_purchases = [
    { id: 'sp-comp', product_id: 'p-1', buyer_profile_id: 'buyer-1', status: 'completed', amount: 10000, is_trial: false, trial_ends_at: null, access_expires_at: null },
    { id: 'sp-pend', product_id: 'p-1', buyer_profile_id: 'buyer-1', status: 'pending', amount: 5000, is_trial: false, trial_ends_at: null, access_expires_at: null },
  ]
  tables.subscriptions = [
    { id: 'sub-1', product_id: 'p-1', buyer_profile_id: 'buyer-1', status: 'active', current_period_end: FUTURE_ISO, price: 10000 },
  ]
  tables.product_applications = [
    { id: 'app-wait', product_id: 'p-1', buyer_profile_id: 'buyer-2', status: 'closed', applied_at: '2026-12-01T00:00:00Z' },
  ]

  const res = await call(tables, 'tok-buyer-1', { action: 'delete_profile', profileId: 'buyer-1' })
  expectEqual(res.status, 200, 'status code')
  expectEqual(res.data.ok, true, 'ok')
  expectEqual(res.data.session, null, 'sole profile session is null')
  expectEqual(res.data.profiles, [], 'no profiles left')

  expectEqual(tables.simple_purchases.length, 1, 'pending purchase removed')
  const saved = tables.simple_purchases[0]
  expectEqual(saved.id, 'sp-comp', 'completed purchase kept')
  expectEqual(saved.status, 'revoked', 'status revoked')
  expectEqual(saved.buyer_profile_id, null, 'fk set null')
  expectEqual(saved.deleted_buyer_first_name, 'Али', 'first name saved')
  expectEqual(saved.deleted_buyer_last_name, 'Каримов', 'last name saved')
  expectEqual(saved.deleted_buyer_nickname, 'ali_buyer', 'nickname saved')
  expectEqual(typeof saved.buyer_deleted_at, 'string', 'buyer_deleted_at set')

  expectEqual(tables.subscriptions.length, 0, 'subscription cascaded')
  expectEqual(tables.direct_threads.length, 0, 'direct thread cascaded')
  expectEqual(tables.direct_messages.length, 0, 'direct message cascaded')
  expectEqual(tables.subscription_price_notifications.length, 0, 'price notifications cascaded')
  expectEqual(tables.product_applications[0]?.status, 'allowed', 'waitlist seat released')
})

Deno.test('delete_profile as sole profile without purchases cleans data and re-login is fresh', async () => {
  const tables = baseTables()
  const res = await call(tables, 'tok-buyer-1', { action: 'delete_profile', profileId: 'buyer-1' })
  expectEqual(res.status, 200, 'status code')
  expectEqual(res.data.ok, true, 'ok')
  expectEqual(res.data.deletedProfileId, 'buyer-1', 'deleted id')
  expectEqual(res.data.session, null, 'session null')
  expectEqual(res.data.profiles, [], 'profiles empty')

  expectEqual(tables.profiles.some((p) => p.id === 'buyer-1'), false, 'profile removed')
  expectEqual(tables.nicknames.some((n) => n.auth_user_id === AUTH_1), false, 'nickname removed')
  expectEqual(tables.creator_sessions.some((s) => s.profile_id === 'buyer-1'), false, 'session removed')
  expectEqual(tables.push_tokens.some((t) => t.user_id === 'buyer-1'), false, 'push token removed')
  expectEqual(tables.material_bookmarks.some((b) => b.user_ref === 'buyer-1'), false, 'bookmark removed')
  expectEqual(tables.push_tokens.some((t) => t.user_id === 'buyer-2'), true, 'other push token kept')
  expectEqual(tables.material_bookmarks.some((b) => b.user_ref === 'buyer-2'), true, 'other bookmark kept')

  tables.profiles.push({
    id: 'buyer-new',
    auth_user_id: AUTH_1,
    type: 'buyer',
    first_name: null,
    last_name: null,
    display_name: 'new_ali',
    created_at: '2026-12-28T12:00:00Z',
  })
  const fakeDb = makeFakeSupabase(tables)
  expectEqual((await buyerProductAccess(fakeDb, 'buyer-new')).size, 0, 'new profile has no access')
  expectEqual(await buyerDeleteStatus(fakeDb, 'buyer-new'), { purchases: [] }, 'new profile has no purchases')
})

Deno.test('delete_profile with seller profile returns seller session and keeps nickname', async () => {
  const tables = baseTables()
  tables.profiles.push({
    id: 'seller-1',
    auth_user_id: AUTH_1,
    type: 'creator',
    display_name: 'Курсы Али',
    handle: 'ali-courses',
    avatar_url: null,
    bio: null,
    last_used_at: '2026-12-19T10:00:00.000Z',
    created_at: '2026-12-05T10:00:00.000Z',
  })
  tables.creator_accounts.push({
    id: 'acc-ali',
    login: 'ali_creator',
    display_name: 'Курсы Али',
    account_type: 'course_creator',
    is_blocked: false,
    email: 'buyer@example.com',
    auth_user_id: AUTH_1,
    profile_id: 'seller-1',
  })
  tables.creator_sessions.push({
    token: 'tok-seller-1',
    creator_name: 'ali_creator',
    profile_id: 'seller-1',
    expires_at: EXPIRES_ISO,
  })

  const res = await call(tables, 'tok-buyer-1', { action: 'delete_profile', profileId: 'buyer-1' })
  expectEqual(res.status, 200, 'status code')
  expectEqual(res.data.ok, true, 'ok')
  expectEqual(res.data.session?.profileId, 'seller-1', 'switched to seller profile')
  expectEqual(res.data.session?.profileType, 'creator', 'seller profile type')
  expectEqual(res.data.profiles.length, 1, 'seller profile remains')
  expectEqual(res.data.profiles[0]?.id, 'seller-1', 'remaining profile id')
  expectEqual(tables.nicknames.some((n) => n.auth_user_id === AUTH_1), true, 'nickname preserved')
  expectEqual(tables.creator_sessions.some((s) => s.token === 'tok-seller-1'), true, 'seller session kept')
  expectEqual(tables.creator_sessions.some((s) => s.token === 'tok-buyer-1'), false, 'buyer session removed')
})

Deno.test('delete_profile_status and delete_profile reject another users profile', async () => {
  const tables = baseTables()
  const statusRes = await call(tables, 'tok-buyer-1', { action: 'delete_profile_status', profileId: 'buyer-2' })
  expectEqual(statusRes.status, 404, 'status forbidden')
  const delRes = await call(tables, 'tok-buyer-1', { action: 'delete_profile', profileId: 'buyer-2' })
  expectEqual(delRes.status, 404, 'delete forbidden')
  expectEqual(tables.profiles.some((p) => p.id === 'buyer-2'), true, 'other profile untouched')
  expectEqual(tables.profiles.some((p) => p.id === 'buyer-1'), true, 'caller profile untouched')
})

Deno.test('delete_profile refuses to delete teacher profile', async () => {
  const tables = baseTables()
  tables.product_teachers = [
    { id: 'pt-link', product_id: 'p-1', teacher_name: 'Али Каримов', profile_id: 'buyer-1' },
  ]
  const res = await call(tables, 'tok-buyer-1', { action: 'delete_profile', profileId: 'buyer-1' })
  expectEqual(res.status, 409, 'teacher blocked')
  expectEqual(res.data.code, 'teacher_profile', 'error code')
  expectEqual(tables.profiles.some((p) => p.id === 'buyer-1'), true, 'profile untouched')
  expectEqual(tables.nicknames.some((n) => n.auth_user_id === AUTH_1), true, 'nickname untouched')
})

Deno.test('delete_profile cancels future lessons and preserves past lessons', async () => {
  const tables = baseTables()
  tables.products = [
    {
      id: 'p-lesson',
      title: 'Индивидуальный урок',
      creator_account_id: 'acc-seller',
      categories: { slug: 'lessons' },
      max_buyers: 1,
      sales_closed: false,
    },
  ]
  tables.schedules = [
    { id: 'sch-1', product_id: 'p-lesson', title: 'Основное расписание', teacher_id: null },
  ]
  tables.time_slots = [
    { id: 'slot-future', schedule_id: 'sch-1', date: '2099-05-10', start_time: '14:00:00', end_time: '15:00:00' },
    { id: 'slot-past', schedule_id: 'sch-1', date: '2020-05-10', start_time: '14:00:00', end_time: '15:00:00' },
  ]
  tables.simple_bookings = [
    { id: 'b-future', schedule_id: 'sch-1', time_slot_id: 'slot-future', buyer_profile_id: 'buyer-1', simple_user_id: null, status: 'confirmed' },
    { id: 'b-past', schedule_id: 'sch-1', time_slot_id: 'slot-past', buyer_profile_id: 'buyer-1', simple_user_id: null, status: 'confirmed' },
  ]
  tables.reschedule_requests = [
    { id: 'rr-future', booking_id: 'b-future', schedule_id: 'sch-1', product_id: 'p-lesson', status: 'pending' },
  ]
  tables.product_applications = [
    { id: 'app-wait', product_id: 'p-lesson', buyer_profile_id: 'buyer-2', status: 'closed', applied_at: '2026-12-01T00:00:00Z' },
  ]

  const res = await call(tables, 'tok-buyer-1', { action: 'delete_profile', profileId: 'buyer-1' })
  expectEqual(res.status, 200, 'status code')
  expectEqual(tables.simple_bookings.length, 1, 'only past booking left')
  expectEqual(tables.simple_bookings[0]?.id, 'b-past', 'past booking kept')
  expectEqual(tables.simple_bookings[0]?.buyer_profile_id, null, 'past booking buyer nulled')
  expectEqual(tables.reschedule_requests.length, 0, 'future reschedule request removed')
  expectEqual(tables.booking_cancellations.length, 1, 'one cancellation inserted')
  const cancel = tables.booking_cancellations[0]
  expectEqual(cancel.booking_id, 'b-future', 'cancelled booking id')
  expectEqual(cancel.user_name, 'Али Каримов', 'student name')
  expectEqual(cancel.simple_user_id, 'buyer-1', 'student id')
  expectEqual(cancel.product_id, 'p-lesson', 'product id')
  expectEqual(cancel.product_title, 'Индивидуальный урок', 'product title')
  expectEqual(cancel.schedule_id, 'sch-1', 'schedule id')
  expectEqual(cancel.schedule_title, 'Основное расписание', 'schedule title')
  expectEqual(cancel.slot_date, '2099-05-10', 'slot date')
  expectEqual(cancel.slot_time, '14:00:00', 'slot time')
  expectEqual(cancel.cancelled_by, 'student', 'cancelled_by student')
  expectEqual(cancel.cancellation_reasons, [], 'empty reasons')
  expectEqual(cancel.cancellation_comment, null, 'null comment')
  expectEqual(cancel.buyer_deleted, true, 'buyer_deleted flag')
  expectEqual(tables.app_notifications.some((n) => n.kind === 'seats_free' && n.product_id === 'p-lesson'), true, 'releaseSeats notified seller')
})

Deno.test('formatDeletedBuyerName formats full name, first name, and nickname fallback', () => {
  expectEqual(formatDeletedBuyerName({ first_name: 'Асель', last_name: 'Жакупова', nickname: 'asel_k' }), 'Асель Ж.', 'first + initial')
  expectEqual(formatDeletedBuyerName({ first_name: 'Асель', last_name: '', nickname: 'asel_k' }), 'Асель', 'first only')
  expectEqual(formatDeletedBuyerName({ first_name: '', last_name: '', nickname: 'asel_k' }), '@asel_k', 'nickname fallback')
})

Deno.test('delete_profile sends one buyer_deleted notification per seller with localized push and lessons flag', async () => {
  const tables = baseTables()
  tables.profiles[0].first_name = 'Асель'
  tables.profiles[0].last_name = 'Жакупова'
  tables.profiles[0].display_name = 'Асель Жакупова'
  tables.nicknames[0].nickname = 'asel_k'
  tables.creator_accounts.push({
    id: 'acc-seller-2',
    login: 'seller_2',
    display_name: 'Школа 2',
    account_type: 'course_creator',
    is_blocked: false,
    email: 'seller2@example.com',
    auth_user_id: 'auth-seller-2',
    profile_id: 'seller-profile-2',
  })
  tables.products = [
    { id: 'p-s1-a', title: 'Уроки', creator_account_id: 'acc-seller', categories: { slug: 'lessons' } },
    { id: 'p-s1-b', title: 'Курс', creator_account_id: 'acc-seller', categories: { slug: 'courses' } },
    { id: 'p-s2-a', title: 'Гайд', creator_account_id: 'acc-seller-2', categories: { slug: 'guides' } },
  ]
  tables.simple_purchases = [
    { id: 'sp-1', product_id: 'p-s1-a', buyer_profile_id: 'buyer-1', status: 'completed', amount: 5000 },
    { id: 'sp-2', product_id: 'p-s1-b', buyer_profile_id: 'buyer-1', status: 'completed', amount: 8000 },
    { id: 'sp-3', product_id: 'p-s2-a', buyer_profile_id: 'buyer-1', status: 'completed', amount: 3000 },
  ]
  tables.schedules = [{ id: 'sch-s1', product_id: 'p-s1-a', title: 'Основное', teacher_id: null }]
  tables.time_slots = [{ id: 'slot-fut', schedule_id: 'sch-s1', date: '2099-05-10', start_time: '14:00:00', end_time: '15:00:00' }]
  tables.simple_bookings = [{ id: 'b-fut', schedule_id: 'sch-s1', time_slot_id: 'slot-fut', buyer_profile_id: 'buyer-1', simple_user_id: null, status: 'confirmed' }]
  tables.booking_reminders = [
    { id: 'rem-unsent', booking_id: 'b-fut', simple_user_id: 'buyer-1', target_role: 'student', sent_at: null },
    { id: 'rem-sent', booking_id: 'b-fut', simple_user_id: 'buyer-1', target_role: 'student', sent_at: '2026-12-01T00:00:00Z' },
  ]

  const pushes: Row[] = []
  const res = await call(tables, 'tok-buyer-1', { action: 'delete_profile', profileId: 'buyer-1' }, { pushPayloads: pushes })
  expectEqual(res.status, 200, 'status code')
  expectEqual(tables.booking_reminders.map((r) => r.id), ['rem-sent'], 'unsent student reminder deleted')

  const buyerDeletedNotifs = tables.app_notifications.filter((n) => n.kind === 'buyer_deleted')
  expectEqual(buyerDeletedNotifs.length, 2, 'one notification per seller')

  const s1Notif = buyerDeletedNotifs.find((n) => n.creator_account_id === 'acc-seller')!
  expectEqual(s1Notif.title, 'Покупатель Асель Ж. удалил(а) профиль', 's1 title')
  expectEqual(s1Notif.body, 'Будущие уроки отменены', 's1 body')
  expectEqual(s1Notif.params, { name: 'Асель Ж.', lessonsCancelled: 1 }, 's1 params')

  const s2Notif = buyerDeletedNotifs.find((n) => n.creator_account_id === 'acc-seller-2')!
  expectEqual(s2Notif.title, 'Покупатель Асель Ж. удалил(а) профиль', 's2 title')
  expectEqual(s2Notif.body, '', 's2 body')
  expectEqual(s2Notif.params, { name: 'Асель Ж.' }, 's2 params')

  const s1Push = pushes.find((p) => p.creatorAccountId === 'acc-seller')!
  expectEqual((s1Push.localized as Record<string, Row>).ru, { title: 'Покупатель Асель Ж. удалил(а) профиль', body: 'Будущие уроки отменены' }, 's1 push ru')
  expectEqual((s1Push.localized as Record<string, Row>).kk, { title: 'Сатып алушы Асель Ж. профилін жойды', body: 'Болашақ сабақтар тоқтатылды' }, 's1 push kk')
  expectEqual((s1Push.localized as Record<string, Row>).en, { title: 'Buyer Асель Ж. deleted their profile', body: 'Upcoming lessons were cancelled' }, 's1 push en')

  const s2Push = pushes.find((p) => p.creatorAccountId === 'acc-seller-2')!
  expectEqual((s2Push.localized as Record<string, Row>).ru.body, '', 's2 push ru empty body')
  expectEqual((s2Push.localized as Record<string, Row>).kk.body, '', 's2 push kk empty body')
  expectEqual((s2Push.localized as Record<string, Row>).en.body, '', 's2 push en empty body')
})

Deno.test('delete_profile succeeds even when notification insert and push fail', async () => {
  const tables = baseTables()
  tables.products = [{ id: 'p-1', title: 'Курс', creator_account_id: 'acc-seller', categories: { slug: 'courses' } }]
  tables.simple_purchases = [{ id: 'sp-1', product_id: 'p-1', buyer_profile_id: 'buyer-1', status: 'completed', amount: 5000 }]
  const res = await call(tables, 'tok-buyer-1', { action: 'delete_profile', profileId: 'buyer-1' }, { failNotifications: true, failPush: true })
  expectEqual(res.status, 200, 'deletion still succeeds')
  expectEqual(res.data.ok, true, 'ok')
  expectEqual(tables.profiles.some((p) => p.id === 'buyer-1'), false, 'profile deleted')
})

Deno.test('delete_profile cleans up pre-issued session and keeps data intact when rpc fails', async () => {
  const tables = baseTables()
  tables.profiles.push({
    id: 'seller-1',
    auth_user_id: AUTH_1,
    type: 'creator',
    display_name: 'Курсы Али',
    handle: 'ali-courses',
    avatar_url: null,
    bio: null,
    last_used_at: '2026-12-19T10:00:00.000Z',
    created_at: '2026-12-05T10:00:00.000Z',
  })
  tables.creator_accounts.push({
    id: 'acc-ali',
    login: 'ali_creator',
    display_name: 'Курсы Али',
    account_type: 'course_creator',
    is_blocked: false,
    email: 'buyer@example.com',
    auth_user_id: AUTH_1,
    profile_id: 'seller-1',
  })
  tables.creator_sessions.push({
    token: 'tok-seller-1',
    creator_name: 'ali_creator',
    profile_id: 'seller-1',
    expires_at: EXPIRES_ISO,
  })
  const initialTokens = tables.creator_sessions.map((s) => String(s.token)).sort()

  const res = await call(tables, 'tok-buyer-1', { action: 'delete_profile', profileId: 'buyer-1' }, { failRpc: true })
  expectEqual(res.status, 500, 'rpc error returns 500')
  expectEqual(tables.profiles.some((p) => p.id === 'buyer-1'), true, 'buyer profile kept')
  expectEqual(tables.nicknames.some((n) => n.auth_user_id === AUTH_1), true, 'nickname kept')
  expectEqual(tables.creator_sessions.map((s) => String(s.token)).sort(), initialTokens, 'pre-issued session removed')
})

Deno.test('seller profile deletion keeps existing behavior', async () => {
  const tables = baseTables()
  tables.profiles.push({
    id: 'seller-1',
    auth_user_id: AUTH_1,
    type: 'creator',
    display_name: 'Курсы Али',
    handle: 'ali-courses',
    avatar_url: null,
    bio: null,
    last_used_at: '2026-12-19T10:00:00.000Z',
    created_at: '2026-12-05T10:00:00.000Z',
  })
  tables.creator_accounts.push({
    id: 'acc-ali',
    login: 'ali_creator',
    display_name: 'Курсы Али',
    account_type: 'course_creator',
    is_blocked: false,
    email: 'buyer@example.com',
    auth_user_id: AUTH_1,
    profile_id: 'seller-1',
  })
  tables.creator_sessions.push({
    token: 'tok-seller-1',
    creator_name: 'ali_creator',
    profile_id: 'seller-1',
    expires_at: EXPIRES_ISO,
  })

  const statusRes = await call(tables, 'tok-seller-1', { action: 'delete_profile_status', profileId: 'seller-1' })
  expectEqual(statusRes.status, 200, 'seller status code')
  expectEqual(statusRes.data, { activeBuyers: 0, salesClosed: false }, 'seller status payload')

  const delRes = await call(tables, 'tok-seller-1', { action: 'delete_profile', profileId: 'seller-1' })
  expectEqual(delRes.status, 200, 'seller delete status')
  expectEqual(delRes.data.ok, true, 'seller delete ok')
  expectEqual(delRes.data.session?.profileId, 'buyer-1', 'switched to buyer')
  expectEqual(tables.profiles.some((p) => p.id === 'seller-1'), false, 'seller deleted')

  const soleTables = baseTables()
  soleTables.profiles = [{
    id: 'seller-only',
    auth_user_id: AUTH_1,
    type: 'creator',
    display_name: 'Только продавец',
    handle: 'only-seller',
    avatar_url: null,
    bio: null,
    last_used_at: '2026-12-19T10:00:00.000Z',
    created_at: '2026-12-05T10:00:00.000Z',
  }]
  soleTables.creator_accounts = [{
    id: 'acc-only',
    login: 'only_creator',
    display_name: 'Только продавец',
    account_type: 'course_creator',
    is_blocked: false,
    email: 'buyer@example.com',
    auth_user_id: AUTH_1,
    profile_id: 'seller-only',
  }]
  soleTables.creator_sessions = [{
    token: 'tok-seller-only',
    creator_name: 'only_creator',
    profile_id: 'seller-only',
    expires_at: EXPIRES_ISO,
  }]

  const lastRes = await call(soleTables, 'tok-seller-only', { action: 'delete_profile', profileId: 'seller-only' })
  expectEqual(lastRes.status, 409, 'sole seller blocked')
  expectEqual(lastRes.data.error, 'last_profile', 'last_profile error')
})
