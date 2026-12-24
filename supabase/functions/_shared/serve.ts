import { issueFilePass, readFilePass } from './filePass.ts'

type Kind = 'session' | 'moderator'
type Handler = (req: Request) => Response | Promise<Response>

const COOKIES: Record<Kind, { name: string; maxAge: number }> = {
  session: { name: '__Host-dostup_session', maxAge: 7 * 24 * 60 * 60 },
  moderator: { name: '__Host-dostup_moderator', maxAge: 30 * 24 * 60 * 60 },
}
const MARKER = /cookie:(?:session|moderator):[0-9a-f]{32}/g

async function markerFor(kind: Kind, token: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  const hex = [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `cookie:${kind}:${hex.slice(0, 32)}`
}

async function tokensFromCookies(req: Request): Promise<Map<string, string>> {
  const tokens = new Map<string, string>()
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const [name, value] = part.trim().split('=')
    for (const kind of Object.keys(COOKIES) as Kind[]) {
      if (value && name === COOKIES[kind].name) tokens.set(await markerFor(kind, value), value)
    }
  }
  return tokens
}

async function readBody(req: Request, headers: Headers, unmask: (value: string) => string): Promise<BodyInit | null> {
  const type = headers.get('content-type') || ''
  if (type.includes('multipart/form-data')) {
    const form = new FormData()
    for (const [key, value] of await req.formData()) {
      if (typeof value === 'string') form.append(key, unmask(value))
      else form.append(key, value, value.name)
    }
    headers.delete('content-type')
    return form
  }
  if (!type.includes('json')) return req.body
  const text = await req.text()
  headers.delete('content-length')
  try {
    return JSON.stringify(JSON.parse(text), (_, value) => typeof value === 'string' ? unmask(value) : value)
  } catch {
    return text
  }
}

async function withCookieTokens(req: Request): Promise<Request> {
  const tokens = await tokensFromCookies(req)
  if (!tokens.size) return req
  const unmaskWithin = (value: string) => value.replace(MARKER, (marker) => tokens.get(marker) ?? marker)
  const url = new URL(req.url)
  for (const [key, value] of [...url.searchParams]) {
    if (tokens.has(value)) url.searchParams.set(key, tokens.get(value)!)
  }
  const headers = new Headers()
  for (const [key, value] of req.headers) headers.set(key, unmaskWithin(value))
  const body = req.body ? await readBody(req, headers, (value) => tokens.get(value) ?? value) : null
  return new Request(url, { method: req.method, headers, body })
}

async function moveTokensToCookies(res: Response, kind: Kind): Promise<Response> {
  if (!res.headers.get('content-type')?.includes('json')) return res
  const data = await res.json()
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  headers.set('Cache-Control', 'no-store')
  const move = async (owner: Record<string, unknown> | null | undefined, field: string, tokenKind: Kind) => {
    const token = owner?.[field]
    if (typeof token !== 'string') return
    const { name, maxAge } = COOKIES[tokenKind]
    headers.append('Set-Cookie', `${name}=${token}; Path=/; Max-Age=${token ? maxAge : 0}; HttpOnly; Secure; SameSite=Lax`)
    if (token) owner![field] = await markerFor(tokenKind, token)
  }
  await move(data, 'token', kind)
  await move(data, 'newToken', kind)
  await move(data?.session, 'token', kind)
  await move(data, 'moderatorToken', 'moderator')
  return new Response(JSON.stringify(data), { status: res.status, headers })
}

export const wantsCookie = (req: Request) => req.headers.get('x-dostup-cookie') === '1'

async function withFilePass(req: Request, res: Response): Promise<Response> {
  for (const [marker, token] of await tokensFromCookies(req)) {
    if (!marker.startsWith('cookie:session:')) continue
    const headers = new Headers(res.headers)
    headers.set('x-dostup-files', `${marker} ${await issueFilePass(token)}`)
    return new Response(res.body, { status: res.status, headers })
  }
  return res
}

export function serve(handler: Handler, issues?: Kind) {
  Deno.serve(async (req) => {
    const res = await handler(await withCookieTokens(req))
    if (!wantsCookie(req)) return res
    return issues ? moveTokensToCookies(res, issues) : withFilePass(req, res)
  })
}

export function serveFiles(handler: Handler) {
  serve(async (req) => {
    if (req.method !== 'GET') return handler(req)
    const url = new URL(req.url)
    for (const [key, value] of [...url.searchParams]) {
      const token = await readFilePass(value)
      if (token) url.searchParams.set(key, token)
    }
    return handler(new Request(url, { headers: req.headers }))
  })
}
