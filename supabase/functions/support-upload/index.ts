import { supportIdentity } from '../_shared/moderation.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { presignPut } from '../_shared/s3.ts'
import { presignChatVideo } from '../_shared/chatAttachments.ts'
import { getServiceKey } from '../_shared/keys.ts'

// Multipart sibling of support-api: takes one file for a support thread and puts it in the
// private support-attachments bucket. It returns a storage path, never a public URL — the
// chat endpoints hand out short-lived signed URLs when they read the thread back.
// Videos instead get a presigned AWS S3 URL (JSON body, action "presign_video") and go
// straight from the browser to S3.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

const MAX_BYTES = 50 * 1024 * 1024

const ALLOWED = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic',
  'video/mp4', 'video/quicktime', 'video/webm',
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

const kindOf = (mime: string): 'image' | 'video' | 'file' =>
  mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : 'file'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, getServiceKey())

    const isJson = (req.headers.get('content-type') || '').includes('application/json')
    const body = isJson ? await req.json().catch(() => ({})) as Record<string, unknown> : null
    const form = isJson ? null : await req.formData()
    const field = (key: string) => String((body ? body[key] : form!.get(key)) || '')
    const file = form ? form.get('file') as File | null : null
    const moderatorToken = field('moderatorToken')
    let threadId: string
    if (moderatorToken) {
      const { data: session } = await supabase.from('moderator_sessions')
        .select('id').eq('token', moderatorToken).gt('expires_at', new Date().toISOString()).maybeSingle()
      if (!session) return json({ error: 'Unauthorized' }, 401)
      const { data: thread } = await supabase.from('support_threads')
        .select('id').eq('id', field('thread_id')).maybeSingle()
      if (!thread) return json({ error: 'Thread not found' }, 404)
      threadId = thread.id
    } else {
      const who = await supportIdentity(supabase, body || {
        token: field('token'), sessionToken: field('sessionToken'),
        creatorToken: field('creatorToken'), creatorName: field('creatorName'),
      })
      if (!who) return json({ error: 'Unauthorized' }, 401)
      const { data: thread, error } = await supabase.from('support_threads')
        .upsert({ user_type: who.userType, user_ref: who.userRef, display_name: who.displayName || who.userRef },
          { onConflict: 'user_type,user_ref' }).select('id').single()
      if (error) return json({ error: error.message }, 500)
      threadId = thread.id
    }
    const presignVideo = body?.action === 'presign_video'

    if (!presignVideo) {
      if (!file) return json({ error: 'No file' }, 400)
      if (file.size > MAX_BYTES) return json({ error: 'File too large' }, 413)
      const mime = file.type || 'application/octet-stream'
      if (!ALLOWED.has(mime)) return json({ error: `Unsupported type: ${mime}` }, 415)
    }

    if (presignVideo) {
      const result = await presignChatVideo('support', threadId, field('file_name'), field('file_type'), Number(body?.file_size) || 0)
      if ('error' in result) return json({ error: result.error }, result.status)
      return json({ success: true, uploadUrl: result.uploadUrl, attachment: result.attachment })
    }

    const upload_file = file!
    const mime = upload_file.type || 'application/octet-stream'
    const ext = (upload_file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)
    const path = `${threadId}/${crypto.randomUUID()}${ext ? `.${ext}` : ''}`

    if (moderatorToken) {
      const signed = await presignPut(`chat/support/${path}`, 600)
      if (!signed) return json({ error: 'Storage unavailable' }, 503)
      const response = await fetch(signed.uploadUrl, {
        method: 'PUT', body: upload_file, headers: { 'Content-Type': mime },
      })
      if (!response.ok) return json({ error: 'Upload failed' }, 502)
      return json({
        success: true,
        attachment: { path: signed.storagePath, name: upload_file.name.slice(0, 200), size: upload_file.size, kind: kindOf(mime) },
      })
    }

    const upload = await supabase.storage
      .from('support-attachments')
      .upload(path, new Uint8Array(await upload_file.arrayBuffer()), { contentType: mime, upsert: false })
    if (upload.error) {
      console.error('support attachment upload failed', upload.error)
      return json({ error: 'Upload failed' }, 500)
    }

    return json({
      success: true,
      attachment: { path, name: upload_file.name.slice(0, 200), size: upload_file.size, kind: kindOf(mime) },
    })
  } catch (e) {
    console.error('support-upload error', e)
    return json({ error: String(e) }, 500)
  }
})
