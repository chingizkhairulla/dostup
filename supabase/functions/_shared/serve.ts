import { issueFilePass, readFilePass } from './filePass.ts'

type Kind = 'session' | 'moderator'
type Handler = (req: Request) => Response | Promise<Response>

const COOKIES: Record<Kind, { name: string; maxAge: number }> = {
  session: { name: '__Host-dostup_session', maxAge: 7 * 24 * 60 * 60 },
  moderator: { name: '__Host-dostup_moderator', maxAge: 30 * 24 * 60 * 60 },
}
// Every login keeps its own cookie, so tabs with different profiles do not sign each other out.
const MAX_LOGINS = 10
const MARKER = /cookie:(?:session|moderator):[0-9a-f]{32}/g

async function markerFor(kind: Kind, token: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  const hex = [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `cookie:${kind}:${hex.slice(0, 32)}`
}

type Login = { kind: Kind; name: string; token: string; marker: string }

const loginCookieName = (kind: Kind, marker: string) => `${COOKIES[kind].name}_${marker.split(':')[2].slice(0, 8)}`

async function readLogins(req: Request): Promise<Login[]> {
  const logins: Login[] = []
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const [name, token] = part.trim().split('=')
    for (const kind of Object.keys(COOKIES) as Kind[]) {
      const base = COOKIES[kind].name
      if (token && (name === base || name.startsWith(`${base}_`))) {
        logins.push({ kind, name, token, marker: await markerFor(kind, token) })
      }
    }
  }
  return logins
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

/** Puts the real tokens back into the request and reports which logins it used. */
async function withCookieTokens(req: Request, logins: Login[]): Promise<{ req: Request; used: Login[] }> {
  if (!logins.length) return { req, used: [] }
  const tokens = new Map(logins.map(({ marker, token }) => [marker, token]))
  const usedMarkers = new Set<string>()
  const unmask = (value: string) => {
    const token = tokens.get(value)
    if (token === undefined) return value
    usedMarkers.add(value)
    return token
  }
  const url = new URL(req.url)
  for (const [key, value] of [...url.searchParams]) {
    if (tokens.has(value)) url.searchParams.set(key, unmask(value))
  }
  const headers = new Headers()
  for (const [key, value] of req.headers) headers.set(key, value.replace(MARKER, unmask))
  const body = req.body ? await readBody(req, headers, unmask) : null
  return {
    req: new Request(url, { method: req.method, headers, body }),
    used: logins.filter(({ marker }) => usedMarkers.has(marker)),
  }
}

async function moveTokensToCookies(res: Response, kind: Kind, logins: Login[], used: Login[]): Promise<Response> {
  if (!res.headers.get('content-type')?.includes('json')) return res
  const data = await res.json()
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  headers.set('Cache-Control', 'no-store')
  const setCookie = (name: string, token: string, maxAge: number) =>
    headers.append('Set-Cookie', `${name}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`)
  const move = async (owner: Record<string, unknown> | null | undefined, field: string, tokenKind: Kind) => {
    const token = owner?.[field]
    if (typeof token !== 'string') return
    if (!token) {
      // Signing out: only the login this page used goes away.
      used.filter((login) => login.kind === tokenKind).forEach((login) => setCookie(login.name, '', 0))
      return
    }
    const { name, maxAge } = COOKIES[tokenKind]
    const marker = await markerFor(tokenKind, token)
    const own = loginCookieName(tokenKind, marker)
    // The plain name holds the latest login for functions deployed before every login had its own cookie.
    setCookie(name, token, maxAge)
    setCookie(own, token, maxAge)
    // Browsers send older cookies first, so the oldest logins make room for the new one.
    const others = logins.filter((login) => login.kind === tokenKind && login.name !== name && login.name !== own)
    others.slice(0, Math.max(0, others.length + 1 - MAX_LOGINS)).forEach((login) => setCookie(login.name, '', 0))
    owner![field] = marker
  }
  await move(data, 'token', kind)
  await move(data, 'newToken', kind)
  await move(data?.session, 'token', kind)
  await move(data, 'moderatorToken', 'moderator')
  return new Response(JSON.stringify(data), { status: res.status, headers })
}

export const wantsCookie = (req: Request) => req.headers.get('x-dostup-cookie') === '1'

async function withFilePass(res: Response, logins: Login[], used: Login[]): Promise<Response> {
  const sessions = logins.filter((login) => login.kind === 'session')
  const single = new Set(sessions.map((login) => login.marker)).size === 1 ? sessions[0] : undefined
  const login = used.find(({ kind }) => kind === 'session') ?? single
  if (!login) return res
  const headers = new Headers(res.headers)
  headers.set('x-dostup-files', `${login.marker} ${await issueFilePass(login.token)}`)
  return new Response(res.body, { status: res.status, headers })
}

export function serve(handler: Handler, issues?: Kind) {
  Deno.serve(async (req) => {
    const logins = await readLogins(req)
    const { req: request, used } = await withCookieTokens(req, logins)
    const res = await handler(request)
    if (!wantsCookie(req)) return res
    return issues ? moveTokensToCookies(res, issues, logins, used) : withFilePass(res, logins, used)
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
