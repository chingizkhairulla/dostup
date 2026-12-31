import { expectEqual, type Tables } from '../_shared/fakeDatabase.ts'

function makeTables(bookingId: string, buyerDeleted: boolean): Tables {
  return {
    booking_cancellations: [
      {
        id: 'c-1',
        booking_id: bookingId,
        user_name: 'Асель',
        product_title: 'Уроки',
        schedule_id: 'sch-1',
        slot_date: '2099-05-10',
        slot_time: '14:00:00',
        cancelled_by: 'student',
        cancellation_reasons: [],
        cancellation_comment: null,
        buyer_deleted: buyerDeleted,
      },
    ],
    schedules: [
      { id: 'sch-1', product_id: 'p-1', teacher_id: null },
    ],
    products: [
      { id: 'p-1', creator_account_id: 'acc-1', creator_id: 'seller1' },
    ],
    push_tokens: [
      { id: 'pt-1', creator_account_id: 'acc-1', user_role: 'creator', fcm_token: 'fcm-seller' },
    ],
  }
}

Deno.test('normal cancellation queries seller push tokens while buyer_deleted skips seller push', async () => {
  Deno.env.set('SUPABASE_URL', 'http://localhost')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test')
  Deno.env.set('FCM_PROJECT_ID', 'test-project')
  const { serve } = Deno
  let handler: ((req: Request) => Promise<Response>) | null = null
  Deno.serve = ((cb: (req: Request) => Promise<Response>) => { handler = cb }) as unknown as typeof Deno.serve
  try {
    await import('./index.ts')
  } finally {
    Deno.serve = serve
  }

  const originalFetch = globalThis.fetch
  const runCase = async (bookingId: string, buyerDeleted: boolean) => {
    const tables = makeTables(bookingId, buyerDeleted)
    let creatorPushChecked = false
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init)
      const url = new URL(req.url)
      if (url.pathname.endsWith('/push_tokens') && url.searchParams.get('user_role') === 'eq.creator') {
        creatorPushChecked = true
      }
      if (url.pathname.endsWith('/booking_cancellations')) return Response.json(tables.booking_cancellations[0])
      if (url.pathname.endsWith('/schedules')) return Response.json(tables.schedules[0])
      if (url.pathname.endsWith('/products')) return Response.json(tables.products[0])
      return Response.json([])
    }) as typeof fetch
    try {
      const res = await handler!(new Request('http://localhost', {
        method: 'POST',
        headers: { Authorization: 'Bearer test' },
        body: JSON.stringify({ type: 'DELETE', old_record: { id: bookingId } }),
      }))
      return { status: res.status, creatorPushChecked }
    } finally {
      globalThis.fetch = originalFetch
    }
  }

  expectEqual(await runCase('b-normal', false), { status: 200, creatorPushChecked: true }, 'normal cancel notifies seller')
  expectEqual(await runCase('b-deleted', true), { status: 200, creatorPushChecked: false }, 'buyer_deleted skips seller push')
})
