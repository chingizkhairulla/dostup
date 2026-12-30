import { expectEqual, loadFunction, type Tables } from '../_shared/fakeDatabase.ts'

const call = await loadFunction(() => import('./index.ts'))

function makeTables(): Tables {
  return {
    creator_sessions: [
      { token: 'seller-a', creator_name: 'a', profile_id: null, expires_at: '2099-01-01T00:00:00Z' },
    ],
    creator_accounts: [{ id: 'a', login: 'a', is_blocked: false }],
    profiles: [
      { id: 'buyer-live', type: 'buyer', display_name: 'Живой', avatar_url: null },
    ],
    products: [{ id: 'p-1', title: 'Курс', creator_account_id: 'a' }],
    simple_purchases: [
      { product_id: 'p-1', buyer_profile_id: 'buyer-live', status: 'completed', is_trial: false, trial_ends_at: null, access_expires_at: null },
      { product_id: 'p-1', buyer_profile_id: 'buyer-deleted', status: 'revoked', is_trial: false, trial_ends_at: null, access_expires_at: null },
    ],
    direct_threads: [
      { id: 'th-del', creator_account_id: 'a', buyer_profile_id: 'buyer-deleted', last_message_at: '2026-12-01T00:00:00Z', last_message_preview: 'Старое', unread_for_creator: 1 },
      { id: 'th-live', creator_account_id: 'a', buyer_profile_id: 'buyer-live', last_message_at: '2026-12-02T00:00:00Z', last_message_preview: 'Привет', unread_for_creator: 0 },
    ],
    direct_messages: [],
    subscriptions: [],
  }
}

Deno.test('list_contacts hides deleted buyer and keeps active buyer', async () => {
  const tables = makeTables()
  const res = await call(tables, 'seller-a', { action: 'list_contacts', as: 'creator' })
  expectEqual(res.status, 200, 'status')
  const peerIds = (res.data.contacts as Array<{ peer_id: string }>).map((c) => c.peer_id)
  expectEqual(peerIds, ['buyer-live'], 'only existing buyer shown')
})

Deno.test('seller cannot read or send messages to deleted buyer', async () => {
  const tables = makeTables()
  const threadRes = await call(tables, 'seller-a', { action: 'get_thread', as: 'creator', peerId: 'buyer-deleted' })
  expectEqual(threadRes.status, 403, 'get_thread forbidden')
  const sendRes = await call(tables, 'seller-a', { action: 'send_message', as: 'creator', peerId: 'buyer-deleted', text: 'Проверка' })
  expectEqual(sendRes.status, 403, 'send_message forbidden')
  expectEqual(tables.direct_messages.length, 0, 'no message stored')
})
