import { expectEqual, type Row, type Tables } from '../_shared/fakeDatabase.ts'

type Handler = (req: Request) => Promise<Response>

const EXPIRES = '2099-01-01T00:00:00Z'
const PARAMS = ['select', 'order', 'limit', 'offset', 'columns']

function matches(row: Row, column: string, filter: string): boolean {
  const value = row[column] ?? null
  if (filter.startsWith('eq.')) return value !== null && String(value) === filter.slice(3)
  if (filter.startsWith('neq.')) return value === null || String(value) !== filter.slice(4)
  if (filter.startsWith('ilike.')) return value !== null && String(value).toLowerCase() === filter.slice(6).toLowerCase()
  if (filter === 'is.null') return value === null
  if (filter === 'not.is.null') return value !== null
  if (filter.startsWith('gt.')) return value !== null && String(value) > filter.slice(3)
  if (filter.startsWith('in.(')) {
    const items = filter.slice(4, -1).split(',').map((item) => item.replaceAll('"', ''))
    return value !== null && items.includes(String(value))
  }
  return true
}

async function answer(tables: Tables, req: Request): Promise<Response> {
  const url = new URL(req.url)
  const table = url.pathname.split('/').pop() ?? ''
  const stored = tables[table] ??= []
  const filters = [...url.searchParams].filter(([column]) => !PARAMS.includes(column) && !column.includes('.'))
  let rows = stored.filter((row) => filters.every(([column, filter]) => matches(row, column, filter)))

  const order = url.searchParams.get('order')
  if (order) {
    const [col, dir] = order.split('.')
    const factor = dir === 'desc' ? -1 : 1
    rows = [...rows].sort((a, b) => String(a[col] ?? '').localeCompare(String(b[col] ?? '')) * factor)
  }

  if (req.method === 'POST') {
    const body = await req.json()
    rows = (Array.isArray(body) ? body : [body]).map((row) => ({ id: crypto.randomUUID(), ...row }))
    stored.push(...rows)
  }
  if (req.method === 'PATCH') {
    const updates = await req.json()
    rows.forEach((row) => Object.assign(row, updates))
  }
  if (req.method === 'DELETE') {
    const remove = new Set(rows)
    tables[table] = stored.filter((row) => !remove.has(row))
  }

  const single = req.headers.get('accept')?.includes('vnd.pgrst.object')
  return Response.json(single ? rows[0] ?? null : rows)
}

Deno.env.set('SUPABASE_URL', 'http://localhost')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test')
let handler: Handler = () => Promise.reject(new Error('No handler'))
const origServe = Deno.serve
Deno.serve = ((cb: Handler) => { handler = cb }) as unknown as typeof Deno.serve
try {
  await import('./index.ts')
} finally {
  Deno.serve = origServe
}

async function call(tables: Tables, body: Row) {
  const origFetch = globalThis.fetch
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    answer(tables, new Request(input, init))) as typeof fetch
  try {
    const res = await handler(new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ creatorToken: 'tok-seller', creatorName: 'seller', ...body }),
    }))
    return { status: res.status, data: await res.json() }
  } finally {
    globalThis.fetch = origFetch
  }
}

function makeTables(): Tables {
  return {
    creator_sessions: [{ token: 'tok-seller', creator_name: 'seller', profile_id: 'seller-p', expires_at: EXPIRES }],
    creator_accounts: [{ id: 'acc-1', login: 'seller', profile_id: 'seller-p', is_blocked: false }],
    products: [{ id: 'p-1', title: 'Курс', creator_account_id: 'acc-1', archived_at: null }],
    profiles: [
      { id: 'buyer-live', auth_user_id: 'auth-live', type: 'buyer', display_name: 'Живой Покупатель' },
      { id: 'buyer-shadow', auth_user_id: 'auth-shadow', type: 'buyer', display_name: 'Чужое Имя' },
    ],
    nicknames: [
      { auth_user_id: 'auth-live', nickname: 'live_nick' },
      { auth_user_id: 'auth-shadow', nickname: 'wrong_nick' },
    ],
    simple_users: [],
    simple_purchases: [
      {
        id: 'sp-deleted',
        product_id: 'p-1',
        buyer_profile_id: 'buyer-shadow',
        simple_user_id: null,
        status: 'revoked',
        amount: 10000,
        created_at: '2026-12-10T00:00:00Z',
        buyer_deleted_at: '2026-12-20T00:00:00Z',
        deleted_buyer_first_name: 'Асель',
        deleted_buyer_last_name: 'Жакупова',
        deleted_buyer_nickname: 'asel_k',
      },
      {
        id: 'sp-live',
        product_id: 'p-1',
        buyer_profile_id: 'buyer-live',
        simple_user_id: null,
        status: 'completed',
        amount: 15000,
        created_at: '2026-12-15T00:00:00Z',
        buyer_deleted_at: null,
      },
    ],
    payment_submissions: [
      { id: 'r-del-old', purchase_id: 'sp-deleted', verification_status: 'confirmed', created_at: '2026-12-01T00:00:00Z', detected_amount: 10000 },
      { id: 'r-del-new', purchase_id: 'sp-deleted', verification_status: 'confirmed', created_at: '2026-12-12T00:00:00Z', detected_amount: 10000 },
      { id: 'r-live-old', purchase_id: 'sp-live', verification_status: 'confirmed', created_at: '2026-12-02T00:00:00Z', detected_amount: 15000 },
      { id: 'r-live-new', purchase_id: 'sp-live', verification_status: 'confirmed', created_at: '2026-12-16T00:00:00Z', detected_amount: 15000 },
    ],
    subscriptions: [],
    product_applications: [],
  }
}

Deno.test('list_purchases uses deleted_buyer snapshot and returns only latest receipt for deleted buyer', async () => {
  const tables = makeTables()
  const res = await call(tables, { action: 'list_purchases' })
  expectEqual(res.status, 200, 'status')
  const list = res.data.purchases as Row[]
  const del = list.find((p) => p.id === 'sp-deleted')!
  const live = list.find((p) => p.id === 'sp-live')!

  expectEqual(del.buyer_deleted, true, 'deleted flag')
  expectEqual(del.user, {
    id: '',
    name: 'Асель Жакупова',
    first_name: 'Асель',
    last_name: 'Жакупова',
    phone: '',
    nickname: 'asel_k',
  }, 'snapshot user ignores profiles')
  expectEqual((del.receipts as Row[]).map((r) => r.id), ['r-del-new'], 'only latest receipt')

  expectEqual(live.buyer_deleted, false, 'live flag')
  expectEqual((live.user as Row).name, 'Живой Покупатель', 'live profile name')
  expectEqual((live.user as Row).nickname, 'live_nick', 'live nickname')
  expectEqual((live.receipts as Row[]).map((r) => r.id), ['r-live-new', 'r-live-old'], 'all receipts for live buyer')
})

Deno.test('set_purchase_access rejects deleted buyer and allows normal buyer', async () => {
  const tables = makeTables()
  for (const mode of ['forever', 'until', 'revoke']) {
    const res = await call(tables, {
      action: 'set_purchase_access',
      purchaseId: 'sp-deleted',
      mode,
      until: '2099-01-01T00:00:00Z',
    })
    expectEqual(res.status, 409, `deleted ${mode} status`)
    expectEqual(res.data.code, 'buyer_deleted', `deleted ${mode} code`)
  }
  expectEqual(tables.simple_purchases[0].status, 'revoked', 'deleted purchase unchanged')

  const liveRes = await call(tables, { action: 'set_purchase_access', purchaseId: 'sp-live', mode: 'revoke' })
  expectEqual(liveRes.status, 200, 'live revoke ok')
  expectEqual(tables.simple_purchases[1].status, 'revoked', 'live purchase updated')
})

Deno.test('update_purchase rejects deleted buyer and allows normal buyer', async () => {
  const tables = makeTables()
  const delRes = await call(tables, {
    action: 'update_purchase',
    purchaseId: 'sp-deleted',
    updates: { status: 'completed', can_choose_teacher: true },
  })
  expectEqual(delRes.status, 409, 'deleted update status')
  expectEqual(delRes.data.code, 'buyer_deleted', 'deleted update code')
  expectEqual(tables.simple_purchases[0].status, 'revoked', 'deleted purchase unchanged')

  const liveRes = await call(tables, {
    action: 'update_purchase',
    purchaseId: 'sp-live',
    updates: { can_choose_teacher: true },
  })
  expectEqual(liveRes.status, 200, 'live update ok')
  expectEqual(tables.simple_purchases[1].can_choose_teacher, true, 'live purchase updated')
})
