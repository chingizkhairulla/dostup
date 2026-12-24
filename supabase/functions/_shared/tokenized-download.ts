import { corsHeaders, json, optionsResponse } from './http.ts'
import { authorizeDownload, mimeForKey, parseS3Path, presignGet } from './s3.ts'
import { serviceClient } from './session.ts'

async function consumeAccessToken(token: string): Promise<string | null> {
  const supabase = serviceClient()
  const { data } = await supabase
    .from('material_access_tokens')
    .select('*')
    .eq('token', token)
    .eq('used', false)
    .maybeSingle()
  if (!data) return null
  if (new Date(data.expires_at) < new Date()) {
    await supabase.from('material_access_tokens').update({ used: true }).eq('id', data.id)
    return null
  }
  await supabase.from('material_access_tokens').update({ used: true }).eq('id', data.id)
  return data.file_path as string
}

const ACTIVE_TYPES = /^(text\/(html|xml|javascript)|application\/(xhtml\+xml|xml|javascript)|image\/svg)/i

function inlineHeaders(type: string): Record<string, string> {
  const safe = !ACTIVE_TYPES.test(type)
  return {
    'Content-Type': safe ? type : 'application/octet-stream',
    'Content-Disposition': safe ? 'inline' : 'attachment',
    'X-Content-Type-Options': 'nosniff',
  }
}

async function proxyPath(path: string, asAttachment = false, req?: Request): Promise<Response> {
  if (path.startsWith('s3://')) {
    const parsed = parseS3Path(path)
    if (!parsed) return json({ error: 'Not an S3 path' }, 400)
    const url = presignGet(parsed.bucket, parsed.key, asAttachment, 300)
    const fetchHeaders: Record<string, string> = {}
    const range = req?.headers.get('range')
    if (range) {
      fetchHeaders['range'] = range
    }
    const s3Response = await fetch(url, { headers: fetchHeaders })
    if (!s3Response.ok && s3Response.status !== 206) return json({ error: 'File not found' }, s3Response.status)
    const fileName = decodeURIComponent(parsed.key.split('/').pop() || 'download')
    
    const responseHeaders: Record<string, string> = {
      ...corsHeaders,
      ...inlineHeaders(s3Response.headers.get('content-type') || mimeForKey(parsed.key)),
      'Accept-Ranges': 'bytes',
    }
    if (asAttachment) {
      responseHeaders['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`
    }
    const contentRange = s3Response.headers.get('content-range')
    if (contentRange) {
      responseHeaders['Content-Range'] = contentRange
    }
    const contentLength = s3Response.headers.get('content-length')
    if (contentLength) {
      responseHeaders['Content-Length'] = contentLength
    }

    return new Response(s3Response.body, {
      status: s3Response.status,
      headers: responseHeaders,
    })
  }

  const supabase = serviceClient()
  const { data, error } = await supabase.storage.from('materials').download(path)
  if (error || !data) return json({ error: 'File not found' }, 404)
  return new Response(data, {
    headers: { ...corsHeaders, ...inlineHeaders(mimeForKey(path)) },
  })
}

export async function handleTokenizedDownload(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const url = new URL(req.url)
    const token = url.searchParams.get('token')
    if (req.method === 'GET' && token) {
      const path = await consumeAccessToken(token)
      if (!path) return json({ error: 'Invalid or expired token' }, 403)
      return proxyPath(path, false)
    }

    if (req.method === 'GET') {
      const path = url.searchParams.get('path') || ''
      const sessionToken = url.searchParams.get('sessionToken') || ''
      const creatorToken = url.searchParams.get('creatorToken') || ''
      const creatorName = url.searchParams.get('creatorName') || ''
      const download = url.searchParams.get('download')
      const isPublicMedia = parseS3Path(path)?.key.startsWith('product-media/') === true
      const ok = isPublicMedia || (await authorizeDownload({ path, sessionToken, creatorToken, creatorName, download: !!download }))
      if (!ok) return json({ error: 'Access denied' }, 403)
      if (isPublicMedia || url.searchParams.get('proxy') === '1') {
        return proxyPath(path, false, req)
      }

      const parsed = parseS3Path(path)
      if (!parsed) return new Response('Not an S3 path', { status: 400 })
      const presigned = presignGet(parsed.bucket, parsed.key, !!download, isPublicMedia ? 86400 : 3600)
      return new Response(null, {
        status: 302,
        headers: {
          ...corsHeaders,
          Location: presigned,
          'Referrer-Policy': 'no-referrer',
          'Cache-Control': isPublicMedia ? 'public, max-age=3600' : 'no-cache',
        },
      })
    }

    const body = await req.json().catch(() => ({}))
    const path = String(body.path || '')
    const defaultProxy = url.pathname.includes('s3-download-proxy')
    const mode = body.mode === 'proxy' || (body.mode !== 'url' && defaultProxy) ? 'proxy' : 'url'
    const isPublicMedia = parseS3Path(path)?.key.startsWith('product-media/') === true
    const ok = isPublicMedia || (await authorizeDownload({
      path,
      sessionToken: String(body.sessionToken || ''),
      creatorToken: String(body.creatorToken || ''),
      creatorName: String(body.creatorName || ''),
      download: !!body.download,
    }))
    if (!ok) return json({ error: 'Access denied' }, 403)

    const parsed = parseS3Path(path)
    if (!parsed) return json({ error: 'Not an S3 path' }, 400)

    if (mode === 'proxy') return proxyPath(path, true)

    const signed = presignGet(parsed.bucket, parsed.key, !!body.download, 3600)
    return json({ url: signed })
  } catch (e) {
    console.error('tokenized-download error', e)
    return json({ error: 'Internal server error' }, 500)
  }
}
