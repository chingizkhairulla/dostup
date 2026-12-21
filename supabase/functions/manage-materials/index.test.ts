type Row = Record<string, unknown>

const purchase = (product_id: string, access_expires_at: string | null) => ({
  product_id, buyer_profile_id: 'buyer', status: 'completed', is_trial: false, trial_ends_at: null, access_expires_at,
})

const tables: Record<string, Row[]> = {
  creator_sessions: [{ token: 'buyer-token', profile_id: 'buyer', expires_at: '2099-01-01T00:00:00Z' }],
  profiles: [{ id: 'buyer', type: 'buyer', display_name: 'Buyer' }],
  simple_purchases: [purchase('paid', null), purchase('expired', '2020-01-01T00:00:00Z')],
  announcements: ['paid', 'expired', 'foreign'].map(id => ({ id: `news-${id}`, product_id: id })),
}

function fakeDatabase(input: RequestInfo | URL): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input))
  let rows = tables[url.pathname.split('/').pop() ?? ''] ?? []
  for (const [column, filter] of url.searchParams) {
    if (filter.startsWith('eq.')) rows = rows.filter(row => String(row[column]) === filter.slice(3))
    if (filter.startsWith('in.(')) {
      const values = filter.slice(4, -1).split(',').map(value => value.replaceAll('"', ''))
      rows = rows.filter(row => values.includes(String(row[column])))
    }
  }
  return Promise.resolve(Response.json(rows))
}

Deno.test('expired products do not hide announcements of the available ones', async () => {
  Deno.env.set('SUPABASE_URL', 'http://localhost')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test')
  const { serve } = Deno
  const { fetch } = globalThis
  let handler: (req: Request) => Promise<Response> = () => Promise.reject(new Error('No handler'))
  Deno.serve = ((callback: typeof handler) => { handler = callback }) as unknown as typeof Deno.serve
  globalThis.fetch = fakeDatabase as typeof fetch

  const list = async (productIds: string[]) => {
    const response = await handler(new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ action: 'list_announcements', sessionToken: 'buyer-token', productIds }),
    }))
    const { announcements } = await response.json()
    return `${response.status} ${(announcements ?? []).map((row: Row) => row.id).join()}`
  }

  try {
    await import('./index.ts')
    const mixed = await list(['paid', 'expired', 'foreign'])
    if (mixed !== '200 news-paid') throw new Error(`Expected only the paid product, got: ${mixed}`)
    const closed = await list(['expired', 'foreign'])
    if (closed !== '200 ') throw new Error(`Expected nothing without access, got: ${closed}`)
  } finally {
    Deno.serve = serve
    globalThis.fetch = fetch
  }
})
