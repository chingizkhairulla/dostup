import { moderatorReports } from '../_shared/moderatorReports.ts'
import { serve } from '../_shared/serve.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { withSignedAttachmentUrls, ATTACHMENT_LABEL, sanitizeChatAttachments } from '../_shared/chatAttachments.ts'
import { getServiceKey } from '../_shared/keys.ts'
import { endSellerSessions } from '../_shared/profiles.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const PBKDF2_ITERATIONS = 100000
function bufToB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const enc = new TextEncoder()
  const km = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' }, km, 256)
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bufToB64(salt.buffer)}$${bufToB64(bits)}`
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, getServiceKey())
    const body = await req.json().catch(() => ({}))
    const { action, token } = body as { action?: string; token?: string }
    if (!token || typeof token !== 'string') return json({ error: 'No token' }, 401)
    const { data: session } = await supabase.from('moderator_sessions').select('*').eq('token', token).maybeSingle()
    if (!session || new Date(session.expires_at) < new Date()) return json({ error: 'Invalid session' }, 401)

    const reportResponse = await moderatorReports(supabase, body)
    if (reportResponse) return reportResponse

    if (action === 'validate') {
      return json({ success: true })
    }

    if (action === 'stats') {
      const { data, error } = await supabase.rpc('moderator_seller_stats')
      if (error) return json({ error: error.message }, 500)
      return json({ success: true, ...data })
    }

    if (action === 'block_creator') {
      const { creator_id, blocked } = body as any
      if (!blocked) {
        const { count, error: historyError } = await supabase.from('product_reports').select('id',{count:'exact',head:true}).eq('creator_account_id',creator_id).eq('status','blocked')
        if (historyError) return json({error:historyError.message},500)
        if (count) return json({error:'Аккаунт заблокирован по жалобе вместе со связанными идентификаторами. Простая разблокировка профиля недоступна.'},400)
      }
      const { error } = await supabase.from('creator_accounts').update({ is_blocked: !!blocked }).eq('id', creator_id)
      if (error) return json({ error: error.message }, 500)
      if (blocked && !(await endSellerSessions(supabase, creator_id))) {
        return json({ error: 'Failed to end sessions' }, 500)
      }
      return json({ success: true })
    }

    if (action === 'reset_creator_password') {
      const { creator_id, new_password } = body as any
      if (typeof new_password !== 'string' || new_password.length < 6 || new_password.length > 200) return json({ error: 'Bad password' }, 400)
      const hash = await hashPassword(new_password)
      const { error } = await supabase.from('creator_accounts').update({ password_hash: hash }).eq('id', creator_id)
      if (error) return json({ error: error.message }, 500)
      // also clean their sessions
      const { data: c } = await supabase.from('creator_accounts').select('login').eq('id', creator_id).maybeSingle()
      if (c?.login) await supabase.from('creator_sessions').delete().eq('creator_name', c.login)
      return json({ success: true })
    }

    if (action === 'delete_creator') {
      const { creator_id } = body as any
      const { data: c } = await supabase.from('creator_accounts').select('login').eq('id', creator_id).maybeSingle()
      if (!c) return json({ error: 'Not found' }, 404)
      // Cascade: products of this creator and their dependents
      const { data: prods } = await supabase.from('products').select('id').eq('creator_account_id', creator_id)
      const productIds = (prods ?? []).map((p: any) => p.id)
      if (productIds.length) {
        // delete schedules -> time_slots -> bookings cascade if FK set; if not, do manually
        const { data: scheds } = await supabase.from('schedules').select('id').in('product_id', productIds)
        const scheduleIds = (scheds ?? []).map((s: any) => s.id)
        if (scheduleIds.length) {
          const { data: slots } = await supabase.from('time_slots').select('id').in('schedule_id', scheduleIds)
          const slotIds = (slots ?? []).map((s: any) => s.id)
          if (slotIds.length) {
            await supabase.from('simple_bookings').delete().in('time_slot_id', slotIds)
            await supabase.from('time_slots').delete().in('id', slotIds)
          }
          await supabase.from('schedules').delete().in('id', scheduleIds)
        }
        await supabase.from('simple_purchases').delete().in('product_id', productIds)
        await supabase.from('materials').delete().in('product_id', productIds)
        await supabase.from('announcements').delete().in('product_id', productIds)
        await supabase.from('product_teachers').delete().in('product_id', productIds)
        await supabase.from('products').delete().in('id', productIds)
      }
      await supabase.from('creator_sessions').delete().eq('creator_name', c.login)
      await supabase.from('support_threads').delete().eq('user_type', 'creator').eq('user_ref', c.login)
      await supabase.from('creator_accounts').delete().eq('id', creator_id)
      return json({ success: true })
    }

    // SUPPORT
    if (action === 'support_list_threads') {
      const { data } = await supabase.from('support_threads').select('*').order('last_message_at', { ascending: false })
      return json({ success: true, threads: data ?? [] })
    }
    if (action === 'support_get_messages') {
      const { thread_id, mark_read } = body as any
      const { data } = await supabase.from('support_messages').select('*').eq('thread_id', thread_id).order('created_at', { ascending: true })
      if (mark_read) {
        await supabase.from('support_threads').update({ unread_for_moderator: 0 }).eq('id', thread_id)
        await supabase.from('support_messages').update({ read_at: new Date().toISOString() }).eq('thread_id', thread_id).eq('sender', 'user').is('read_at', null)
      }
      // Attachments are private (bucket or S3), so sign them for the moderator too.
      const messages = await withSignedAttachmentUrls(supabase, 'support-attachments', data ?? [])
      return json({ success: true, messages })
    }
    if (action === 'support_send_message') {
      const { thread_id, text, attachments } = body
      const clean = typeof text === 'string' ? text.trim() : ''
      const files = sanitizeChatAttachments(attachments, thread_id, 'support')
      if (!files || clean.length > 4000 || (!clean && !files.length)) return json({ error: 'Bad message' }, 400)
      const { error } = await supabase.rpc('post_support_message', {
        p_thread: thread_id, p_sender: 'moderator', p_text: clean, p_files: files,
        p_preview: clean || files.map(f => ATTACHMENT_LABEL[f.kind]).join(', '),
      })
      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    }

    // TOPIC SUGGESTIONS
    if (action === 'list_topic_suggestions') {
      const { status } = body as any
      let query = supabase
        .from('topics')
        .select(`
          id,
          category_id,
          subcategory_id,
          name,
          normalized_name,
          status,
          created_at,
          created_by,
          categories:category_id (name_ru, slug),
          subcategories:subcategory_id (name_ru, slug)
        `)
        .order('created_at', { ascending: false })

      if (status && status !== 'all') {
        query = query.eq('status', status)
      }
      const { data, error } = await query
      if (error) return json({ error: error.message }, 500)

      // Lookup profiles to resolve handle/username to display_name
      const createdByHandles = (data ?? []).map((r: any) => r.created_by).filter(Boolean)
      let profileMap: Record<string, string> = {}
      if (createdByHandles.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('handle, display_name')
          .in('handle', createdByHandles)
        if (profs) {
          profs.forEach((p: any) => {
            if (p.handle && p.display_name) profileMap[p.handle] = p.display_name
          })
        }
      }

      const items = (data ?? []).map((row: any) => ({
        id: row.id,
        name: row.name,
        normalized_name: row.normalized_name,
        category_id: row.category_id,
        subcategory_id: row.subcategory_id,
        category_name: row.categories?.name_ru || '',
        subcategory_name: row.subcategories?.name_ru || '',
        status: row.status,
        created_at: row.created_at,
        created_by: profileMap[row.created_by] || row.created_by,
      }))

      return json({ success: true, topics: items })
    }

    if (action === 'update_topic_suggestion') {
      const { topic_id, name } = body as any
      if (!topic_id || !name?.trim()) return json({ error: 'topic_id and name required' }, 400)
      const formatted = name.trim()
      const normalized = formatted.toLowerCase().replace(/\s+/g, ' ')
      const { error } = await supabase
        .from('topics')
        .update({
          name: formatted,
          normalized_name: normalized,
        })
        .eq('id', topic_id)
      if (error) return json({ error: error.message }, 500)
      return json({ success: true, name: formatted, normalized_name: normalized })
    }

    if (action === 'approve_topic_suggestion') {
      const { topic_id, name } = body as any
      if (!topic_id) return json({ error: 'No topic_id' }, 400)
      const updateData: Record<string, any> = {
        status: 'approved',
        reviewed_at: new Date().toISOString(),
        reviewed_by: 'moderator',
      }
      if (name && typeof name === 'string' && name.trim()) {
        updateData.name = name.trim()
        updateData.normalized_name = name.trim().toLowerCase().replace(/\s+/g, ' ')
      }
      const { error } = await supabase
        .from('topics')
        .update(updateData)
        .eq('id', topic_id)
      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    }

    if (action === 'reject_topic_suggestion') {
      const { topic_id } = body as any
      if (!topic_id) return json({ error: 'No topic_id' }, 400)
      const { error } = await supabase
        .from('topics')
        .update({
          status: 'rejected',
          reviewed_at: new Date().toISOString(),
          reviewed_by: 'moderator',
        })
        .eq('id', topic_id)
      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error('moderator-api error', e)
    return json({ error: String(e) }, 500)
  }
})