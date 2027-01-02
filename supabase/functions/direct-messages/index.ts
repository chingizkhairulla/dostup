import { json, optionsResponse } from '../_shared/http.ts'
import { resolveCaller, serviceClient, unauthorized, forbidden } from '../_shared/session.ts'
import {
  ATTACHMENT_LABEL,
  presignChatVideo,
  sanitizeChatAttachments,
  withSignedAttachmentUrls,
} from '../_shared/chatAttachments.ts'
import { purchaseAccessOpen, subscriptionGrantsAccess, trialOpen } from '../_shared/subscription.ts'
import { serve } from '../_shared/serve.ts'
import { notify } from '../_shared/trial.ts'
import { messageNotice, messagePreview } from '../_shared/messageNotice.ts'

// Personal chats between a seller and the people who bought their products, or who wrote to
// the seller from a storefront.
// The seller sees one chat per buyer (tagged with the products they bought and whether their
// access is still active); the buyer sees one chat per seller they bought from.

const BUCKET = 'direct-attachments'
const MAX_BYTES = 50 * 1024 * 1024
const ALLOWED = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'application/zip',
])

type Supabase = ReturnType<typeof serviceClient>
type Side = 'creator' | 'buyer'
type Me = { side: Side; creatorAccountId?: string; buyerProfileId?: string }

type PurchaseRow = {
  product_id: string
  buyer_profile_id: string | null
  status: string
  is_trial: boolean | null
  trial_ends_at: string | null
  access_expires_at: string | null
}

async function whoAmI(supabase: Supabase, body: Record<string, unknown>): Promise<Me | null> {
  const caller = await resolveCaller(supabase, body)
  if (!caller) return null
  if (body.as === 'creator') {
    return caller.kind === 'creator' ? { side: 'creator', creatorAccountId: caller.accountId } : null
  }
  if (caller.kind !== 'user') return null
  const { data: profile } = await supabase.from('profiles').select('type').eq('id', caller.userId).maybeSingle()
  return profile?.type === 'buyer' ? { side: 'buyer', buyerProfileId: caller.userId } : null
}

/** Paid (or closed) purchases linking this seller and buyer; none means they may not chat. */
async function pairPurchases(supabase: Supabase, creatorAccountId: string, buyerProfileId: string) {
  const { data: products } = await supabase.from('products').select('id').eq('creator_account_id', creatorAccountId)
  const ids = (products ?? []).map((p: { id: string }) => p.id)
  if (!ids.length) return []
  const { data } = await supabase
    .from('simple_purchases')
    .select('product_id, buyer_profile_id, status, is_trial, trial_ends_at, access_expires_at')
    .eq('buyer_profile_id', buyerProfileId)
    .in('product_id', ids)
    .in('status', ['completed', 'revoked'])
  return (data ?? []) as PurchaseRow[]
}

function purchaseActive(p: PurchaseRow, sub: { status: string; current_period_end: string } | undefined) {
  if (p.status !== 'completed') return false
  if (sub) return subscriptionGrantsAccess(sub as never)
  if (p.is_trial) return trialOpen(p)
  return purchaseAccessOpen(p)
}

async function findThread(supabase: Supabase, creatorAccountId: string, buyerProfileId: string) {
  const { data } = await supabase
    .from('direct_threads')
    .select('*')
    .eq('creator_account_id', creatorAccountId)
    .eq('buyer_profile_id', buyerProfileId)
    .maybeSingle()
  return data as Record<string, unknown> & { id: string; unread_for_creator: number; unread_for_buyer: number } | null
}

async function ensureThread(supabase: Supabase, creatorAccountId: string, buyerProfileId: string) {
  const existing = await findThread(supabase, creatorAccountId, buyerProfileId)
  if (existing) return existing
  const { data, error } = await supabase
    .from('direct_threads')
    .insert({ creator_account_id: creatorAccountId, buyer_profile_id: buyerProfileId })
    .select('*')
    .single()
  // Two first messages at once: the other insert won, read it back.
  if (error) return findThread(supabase, creatorAccountId, buyerProfileId)
  return data
}

/** The sender's name as the other side sees it in the chat list. */
async function senderName(supabase: Supabase, side: Side, pair: { creatorAccountId: string; buyerProfileId: string }) {
  if (side === 'buyer') {
    const { data } = await supabase.from('profiles').select('display_name').eq('id', pair.buyerProfileId).maybeSingle()
    return (data?.display_name as string | null) || ''
  }
  const { data: account } = await supabase
    .from('creator_accounts')
    .select('login, display_name, profile_id')
    .eq('id', pair.creatorAccountId)
    .maybeSingle()
  if (!account) return ''
  const { data: profile } = account.profile_id
    ? await supabase.from('profiles').select('display_name').eq('id', account.profile_id).maybeSingle()
    : { data: null }
  return (profile?.display_name as string | null) || account.display_name || account.login || ''
}

async function notifyPeer(
  supabase: Supabase,
  side: Side,
  pair: { creatorAccountId: string; buyerProfileId: string },
  preview: string,
) {
  try {
    const notice = messageNotice({ name: await senderName(supabase, side, pair) }, messagePreview(preview))
    await notify(supabase, side === 'creator' ? { buyerProfileId: pair.buyerProfileId } : { creatorAccountId: pair.creatorAccountId }, notice)
  } catch (error) {
    // The message is sent; a missed notification must not fail it.
    console.error('message notification failed', error)
  }
}

/** Resolves the pair (seller account, buyer profile) for a request and checks they may talk. */
async function resolvePair(supabase: Supabase, me: Me, peerId: string) {
  if (!peerId) return null
  const creatorAccountId = me.side === 'creator' ? me.creatorAccountId! : peerId
  const buyerProfileId = me.side === 'buyer' ? me.buyerProfileId! : peerId
  const purchases = await pairPurchases(supabase, creatorAccountId, buyerProfileId)
  // A buyer who opened the chat from a storefront has a thread without any purchase.
  if (!purchases.length && !(await findThread(supabase, creatorAccountId, buyerProfileId))) return null
  return { creatorAccountId, buyerProfileId }
}

/** The seller behind a product or a storefront handle, for a chat started from there. */
async function sellerForStorefront(supabase: Supabase, productId: string, handle: string) {
  if (productId) {
    const { data } = await supabase.from('products').select('id, creator_account_id').eq('id', productId).is('archived_at', null).maybeSingle()
    return data?.creator_account_id ? { creatorAccountId: data.creator_account_id as string, productId: data.id as string } : null
  }
  if (!handle) return null
  const { data: profile } = await supabase.from('profiles').select('id').eq('handle', handle).maybeSingle()
  if (!profile) return null
  const { data: account } = await supabase.from('creator_accounts').select('id').eq('profile_id', profile.id).maybeSingle()
  return account ? { creatorAccountId: account.id as string, productId: null } : null
}

async function listForCreator(supabase: Supabase, creatorAccountId: string) {
  const { data: products } = await supabase
    .from('products')
    .select('id, title')
    .eq('creator_account_id', creatorAccountId)
  const productIds = (products ?? []).map((p: { id: string }) => p.id)
  const { data: purchases } = productIds.length ? await supabase
    .from('simple_purchases')
    .select('product_id, buyer_profile_id, status, is_trial, trial_ends_at, access_expires_at')
    .in('product_id', productIds)
    .in('status', ['completed', 'revoked'])
    .not('buyer_profile_id', 'is', null) : { data: [] }
  const rows = (purchases ?? []) as PurchaseRow[]
  // People who wrote from a storefront without buying are chats too, once there is a message.
  const { data: threads } = await supabase
    .from('direct_threads')
    .select('*')
    .eq('creator_account_id', creatorAccountId)
  const started = ((threads ?? []) as { buyer_profile_id: string; last_message_at: string | null }[])
    .filter((t) => t.last_message_at)
  const buyerIds = [
    ...new Set([
      ...rows.map((r) => r.buyer_profile_id!),
      ...started.map((t) => t.buyer_profile_id),
    ]),
  ]
  if (!buyerIds.length) return []

  const [{ data: profiles }, { data: subs }] = await Promise.all([
    supabase.from('profiles').select('id, display_name, avatar_url').in('id', buyerIds),
    productIds.length ? supabase
      .from('subscriptions')
      .select('product_id, buyer_profile_id, status, current_period_end')
      .in('product_id', productIds)
      .in('buyer_profile_id', buyerIds) : { data: [] },
  ])
  const subByKey = new Map(
    ((subs ?? []) as { product_id: string; buyer_profile_id: string; status: string; current_period_end: string }[])
      .map((s) => [`${s.product_id}:${s.buyer_profile_id}`, s]),
  )
  const threadByBuyer = new Map(((threads ?? []) as { buyer_profile_id: string }[]).map((t) => [t.buyer_profile_id, t]))
  const profileById = new Map(((profiles ?? []) as { id: string }[]).map((p) => [p.id, p]))

  return buyerIds.map((buyerId) => {
    const mine = rows.filter((r) => r.buyer_profile_id === buyerId)
    const active = mine.some((r) => purchaseActive(r, subByKey.get(`${r.product_id}:${buyerId}`)))
    const profile = profileById.get(buyerId) as { display_name?: string | null; avatar_url?: string | null } | undefined
    const thread = threadByBuyer.get(buyerId) as Record<string, unknown> | undefined
    return {
      peer_id: buyerId,
      name: profile?.display_name || 'Покупатель',
      avatar_url: profile?.avatar_url ?? null,
      product_ids: [...new Set(mine.map((r) => r.product_id))],
      active,
      // Storefront chat of someone without access: shown under that product's tab.
      origin_product_id: (thread?.origin_product_id as string | null | undefined) ?? null,
      last_message_at: thread?.last_message_at ?? null,
      last_message_preview: thread?.last_message_preview ?? null,
      unread: Number(thread?.unread_for_creator ?? 0),
    }
  })
}

async function listForBuyer(supabase: Supabase, buyerProfileId: string) {
  const { data: purchases } = await supabase
    .from('simple_purchases')
    .select('product_id, buyer_profile_id, status, is_trial, trial_ends_at, access_expires_at')
    .eq('buyer_profile_id', buyerProfileId)
    .in('status', ['completed', 'revoked'])
  const rows = (purchases ?? []) as PurchaseRow[]
  const productIds = [...new Set(rows.map((r) => r.product_id))]
  const [{ data: products }, { data: subs }, { data: threads }] = await Promise.all([
    productIds.length ? supabase.from('products').select('id, creator_account_id').in('id', productIds) : { data: [] },
    productIds.length ? supabase
      .from('subscriptions')
      .select('product_id, status, current_period_end')
      .eq('buyer_profile_id', buyerProfileId)
      .in('product_id', productIds) : { data: [] },
    supabase.from('direct_threads').select('*').eq('buyer_profile_id', buyerProfileId),
  ])
  const creatorByProduct = new Map(
    ((products ?? []) as { id: string; creator_account_id: string | null }[]).map((p) => [p.id, p.creator_account_id]),
  )
  const subByProduct = new Map(
    ((subs ?? []) as { product_id: string; status: string; current_period_end: string }[]).map((s) => [s.product_id, s]),
  )
  // Sellers this buyer wrote to from a storefront count too, bought or not.
  const creatorIds = [
    ...new Set([
      ...[...creatorByProduct.values()].filter(Boolean),
      ...((threads ?? []) as { creator_account_id: string }[]).map((t) => t.creator_account_id),
    ]),
  ] as string[]
  if (!creatorIds.length) return []
  const { data: accounts } = await supabase.from('creator_accounts').select('id, login, profile_id').in('id', creatorIds)
  const profileIds = ((accounts ?? []) as { profile_id: string | null }[]).map((a) => a.profile_id).filter(Boolean) as string[]
  const { data: profiles } = profileIds.length
    ? await supabase.from('profiles').select('id, display_name, avatar_url').in('id', profileIds)
    : { data: [] }
  const profileById = new Map(((profiles ?? []) as { id: string }[]).map((p) => [p.id, p]))
  const threadByCreator = new Map(((threads ?? []) as { creator_account_id: string }[]).map((t) => [t.creator_account_id, t]))

  return ((accounts ?? []) as { id: string; login: string; profile_id: string | null }[]).map((account) => {
    const mine = rows.filter((r) => creatorByProduct.get(r.product_id) === account.id)
    const profile = (account.profile_id ? profileById.get(account.profile_id) : undefined) as
      | { display_name?: string | null; avatar_url?: string | null }
      | undefined
    const thread = threadByCreator.get(account.id) as Record<string, unknown> | undefined
    return {
      peer_id: account.id,
      name: profile?.display_name || account.login,
      avatar_url: profile?.avatar_url ?? null,
      product_ids: [...new Set(mine.map((r) => r.product_id))],
      active: mine.some((r) => purchaseActive(r, subByProduct.get(r.product_id))),
      last_message_at: thread?.last_message_at ?? null,
      last_message_preview: thread?.last_message_preview ?? null,
      unread: Number(thread?.unread_for_buyer ?? 0),
    }
  })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const supabase = serviceClient()
    const isMultipart = (req.headers.get('content-type') || '').includes('multipart/form-data')
    const form = isMultipart ? await req.formData() : null
    const body: Record<string, unknown> = form
      ? Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'))
      : await req.json().catch(() => ({}))
    const action = String(body.action || (form ? 'upload' : ''))

    const me = await whoAmI(supabase, body)
    if (!me) return unauthorized()

    if (action === 'contact_seller') {
      if (me.side !== 'buyer' || !me.buyerProfileId) return forbidden()
      const handle = String(body.handle || '').trim()
      const requestId = String(body.requestId || '')
      if (!handle || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId)) {
        return json({ error: 'Invalid contact request' }, 400)
      }
      const { data: seller, error } = await supabase.rpc('get_seller_storefront', { p_handle: handle })
      if (error) throw error
      if (!seller?.length) return json({ error: 'Storefront not found' }, 404)
      const { data: peer, error: contactError } = await supabase.rpc('contact_storefront_seller', {
        p_handle: handle, p_buyer: me.buyerProfileId, p_request: requestId,
      })
      if (contactError) throw contactError
      if (!peer) {
        // Writing to your own storefront is the usual reason; say so instead of a vague error.
        const { data: sides } = await supabase.from('profiles').select('auth_user_id')
          .or(`id.eq.${me.buyerProfileId},handle.eq.${seller[0].handle}`)
        const own = sides?.length === 2 && sides[0].auth_user_id && sides[0].auth_user_id === sides[1].auth_user_id
        return own ? json({ error: 'own_storefront' }, 409) : forbidden()
      }
      // Opened from a product: the seller finds the chat under that product.
      const productId = String(body.productId || '')
      if (productId) {
        const origin = await sellerForStorefront(supabase, productId, '')
        if (origin?.creatorAccountId === peer) {
          await supabase.from('direct_threads').update({ origin_product_id: origin.productId })
            .eq('creator_account_id', peer).eq('buyer_profile_id', me.buyerProfileId)
        }
      }
      return json({ peerId: peer })
    }

    if (action === 'list_contacts') {
      const contacts = me.side === 'creator'
        ? await listForCreator(supabase, me.creatorAccountId!)
        : await listForBuyer(supabase, me.buyerProfileId!)
      return json({ contacts })
    }

    // "Чат" on a product or seller storefront: makes sure the thread exists and remembers where
    // it was opened, so the seller finds it under that product (or under "Inactive").
    if (action === 'start') {
      if (me.side !== 'buyer') return forbidden()
      const seller = await sellerForStorefront(supabase, String(body.productId || ''), String(body.sellerHandle || ''))
      if (!seller) return json({ error: 'Not found' }, 404)
      const thread = await ensureThread(supabase, seller.creatorAccountId, me.buyerProfileId!)
      if (!thread) return json({ error: 'Thread unavailable' }, 500)
      if ((thread as Record<string, unknown>).origin_product_id !== seller.productId) {
        await supabase.from('direct_threads').update({ origin_product_id: seller.productId }).eq('id', thread.id)
      }
      return json({ peerId: seller.creatorAccountId })
    }

    const pair = await resolvePair(supabase, me, String(body.peerId || ''))
    if (!pair) return forbidden()

    if (action === 'get_thread') {
      const thread = await findThread(supabase, pair.creatorAccountId, pair.buyerProfileId)
      if (!thread) return json({ messages: [] })
      const { data: rows } = await supabase
        .from('direct_messages')
        .select('*')
        .eq('thread_id', thread.id)
        .order('created_at', { ascending: true })
      const messages = await withSignedAttachmentUrls(supabase, BUCKET, rows ?? [])
      const unreadColumn = me.side === 'creator' ? 'unread_for_creator' : 'unread_for_buyer'
      if (Number(thread[unreadColumn] ?? 0) > 0) {
        await supabase.from('direct_threads').update({ [unreadColumn]: 0 }).eq('id', thread.id)
      }
      return json({ messages })
    }

    if (action === 'upload' || action === 'presign_video') {
      const thread = await ensureThread(supabase, pair.creatorAccountId, pair.buyerProfileId)
      if (!thread) return json({ error: 'Thread unavailable' }, 500)

      if (action === 'presign_video') {
        const result = await presignChatVideo(
          'direct',
          thread.id,
          String(body.file_name || ''),
          String(body.file_type || ''),
          Number(body.file_size) || 0,
        )
        if ('error' in result) return json({ error: result.error }, result.status)
        return json({ uploadUrl: result.uploadUrl, attachment: result.attachment })
      }

      const file = form?.get('file')
      if (!(file instanceof File)) return json({ error: 'No file' }, 400)
      if (file.size > MAX_BYTES) return json({ error: 'File too large' }, 413)
      const mime = file.type || 'application/octet-stream'
      if (!ALLOWED.has(mime)) return json({ error: `Unsupported type: ${mime}` }, 415)
      const ext = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)
      const path = `${thread.id}/${crypto.randomUUID()}${ext ? `.${ext}` : ''}`
      const upload = await supabase.storage
        .from(BUCKET)
        .upload(path, new Uint8Array(await file.arrayBuffer()), { contentType: mime, upsert: false })
      if (upload.error) {
        console.error('direct attachment upload failed', upload.error)
        return json({ error: 'Upload failed' }, 500)
      }
      return json({
        attachment: {
          path,
          name: file.name.slice(0, 200),
          size: file.size,
          kind: mime.startsWith('image/') ? 'image' : 'file',
        },
      })
    }

    if (action === 'send_message') {
      const text = typeof body.text === 'string' ? body.text.trim() : ''
      if (text.length > 4000) return json({ error: 'Bad text' }, 400)
      const thread = await ensureThread(supabase, pair.creatorAccountId, pair.buyerProfileId)
      if (!thread) return json({ error: 'Thread unavailable' }, 500)
      const files = sanitizeChatAttachments(body.attachments, thread.id, 'direct')
      if (files === null) return json({ error: 'Bad attachments' }, 400)
      if (!text && !files.length) return json({ error: 'Empty message' }, 400)

      const { data: message, error } = await supabase
        .from('direct_messages')
        .insert({ thread_id: thread.id, sender: me.side, text, attachments: files })
        .select('*')
        .single()
      if (error) return json({ error: error.message }, 500)

      const preview = text || files.map((f) => ATTACHMENT_LABEL[f.kind]).join(', ')
      const peerUnread = me.side === 'creator' ? 'unread_for_buyer' : 'unread_for_creator'
      await supabase
        .from('direct_threads')
        .update({
          last_message_at: new Date().toISOString(),
          last_message_preview: preview.slice(0, 200),
          [peerUnread]: Number(thread[peerUnread] ?? 0) + 1,
        })
        .eq('id', thread.id)
      // «Новое сообщение — {имя}: …» in the bell and as a push, to the other side only.
      await notifyPeer(supabase, me.side, pair, preview)
      return json({ message })
    }

    if (action === 'edit_message' || action === 'delete_message') {
      const thread = await findThread(supabase, pair.creatorAccountId, pair.buyerProfileId)
      if (!thread) return json({ error: 'Not found' }, 404)
      const messageId = String(body.messageId || '')
      const { data: message } = await supabase
        .from('direct_messages')
        .select('id, sender, text, attachments')
        .eq('id', messageId)
        .eq('thread_id', thread.id)
        .maybeSingle()
      // Only the sender may change or remove a message.
      if (!message || message.sender !== me.side) return forbidden()

      if (action === 'edit_message') {
        const text = typeof body.text === 'string' ? body.text.trim() : ''
        if (text.length > 4000) return json({ error: 'Bad text' }, 400)
        const files = (message.attachments ?? []) as { kind: keyof typeof ATTACHMENT_LABEL }[]
        if (!text && !files.length) return json({ error: 'Empty message' }, 400)
        const { error } = await supabase
          .from('direct_messages')
          .update({ text, edited_at: new Date().toISOString() })
          .eq('id', message.id)
        if (error) return json({ error: error.message }, 500)
      } else {
        // The peer's unread count covers the sender's latest messages; if this is one of
        // them, it stops counting once it is gone.
        const peerUnread = me.side === 'creator' ? 'unread_for_buyer' : 'unread_for_creator'
        const unread = Number(thread[peerUnread] ?? 0)
        let wasUnread = false
        if (unread > 0) {
          const { data: recent } = await supabase
            .from('direct_messages')
            .select('id')
            .eq('thread_id', thread.id)
            .eq('sender', me.side)
            .order('created_at', { ascending: false })
            .limit(unread)
          wasUnread = (recent ?? []).some((r: { id: string }) => r.id === message.id)
        }

        const { error } = await supabase.from('direct_messages').delete().eq('id', message.id)
        if (error) return json({ error: error.message }, 500)
        if (wasUnread) {
          await supabase.from('direct_threads').update({ [peerUnread]: unread - 1 }).eq('id', thread.id)
        }
        const stored = ((message.attachments ?? []) as { path: string }[])
          .map((a) => a.path)
          .filter((p) => !p.startsWith('s3://'))
        if (stored.length) await supabase.storage.from(BUCKET).remove(stored)
      }

      // The chat list shows the newest message, which may just have changed or gone.
      const { data: last } = await supabase
        .from('direct_messages')
        .select('text, attachments, created_at')
        .eq('thread_id', thread.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      const lastFiles = (last?.attachments ?? []) as { kind: keyof typeof ATTACHMENT_LABEL }[]
      await supabase
        .from('direct_threads')
        .update({
          last_message_at: last?.created_at ?? null,
          last_message_preview: last
            ? (last.text || lastFiles.map((f) => ATTACHMENT_LABEL[f.kind]).join(', ')).slice(0, 200)
            : null,
        })
        .eq('id', thread.id)
      return json({ ok: true })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error('direct-messages error', e)
    return json({ error: 'Internal error' }, 500)
  }
})
