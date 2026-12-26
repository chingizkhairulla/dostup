import { expectEqual, loadFunction, scheduleTables } from './fakeDatabase.ts'
import { issueFilePass } from './filePass.ts'
import { serve, serveFiles } from './serve.ts'

type Handler = (req: Request) => Promise<Response>

function capture(...args: Parameters<typeof serve>): Handler {
  return captureServe(() => serve(...args))
}

function captureServe(start: () => void): Handler {
  const original = Deno.serve
  let served: Handler = () => Promise.reject(new Error('No handler'))
  Deno.serve = ((callback: Handler) => { served = callback }) as unknown as typeof Deno.serve
  start()
  Deno.serve = original
  return served
}

const login = capture(() => Response.json({ success: true, token: 'secret', session: { token: 'other' } }), 'session')
const echo = capture(async (req) => {
  const type = req.headers.get('content-type') || ''
  const body = type.includes('form') ? Object.fromEntries(await req.formData()) : await req.text()
  return Response.json({
    body, bearer: req.headers.get('authorization'), query: new URL(req.url).searchParams.get('creatorToken'),
  })
})

const wanted = { 'x-dostup-cookie': '1' }
const signedIn = await login(new Request('http://localhost', { headers: wanted }))
const { token: marker } = await signedIn.json()
const cookie = '__Host-dostup_session=secret'

Deno.test('the page gets a marker and the browser keeps the token', () => {
  if (!/^cookie:session:[0-9a-f]{32}$/.test(marker)) throw new Error(`marker: ${marker}`)
  const cookies = signedIn.headers.getSetCookie()
  expectEqual(cookies[0], '__Host-dostup_session=secret; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax', 'cookie')
  expectEqual(cookies.length, 2, 'cookies')
})

Deno.test('an old page gets the token as before', async () => {
  const response = await login(new Request('http://localhost'))
  expectEqual((await response.json()).token, 'secret', 'token')
  expectEqual(response.headers.getSetCookie(), [], 'cookies')
})

Deno.test('the marker opens the session only with its cookie', async () => {
  const send = async (value: string) => {
    const response = await echo(new Request(`http://localhost/?creatorToken=${marker}`, {
      method: 'POST',
      headers: { cookie: value, 'content-type': 'application/json', authorization: `Bearer ${marker}` },
      body: JSON.stringify({ token: marker, text: `keep ${marker}` }),
    }))
    return await response.json()
  }
  const own = await send(`a=b; ${cookie}`)
  expectEqual(JSON.parse(own.body), { token: 'secret', text: `keep ${marker}` }, 'body')
  expectEqual([own.bearer, own.query], ['Bearer secret', 'secret'], 'header and query')
  for (const value of ['', '__Host-dostup_session=another', '__Host-dostup_moderator=secret']) {
    const other = await send(value)
    expectEqual([JSON.parse(other.body).token, other.bearer, other.query], [marker, `Bearer ${marker}`, marker], value)
  }
})

Deno.test('forms keep their files', async () => {
  const form = new FormData()
  form.append('creatorToken', marker)
  form.append('file', new File(['x'], 'a.txt', { type: 'text/plain' }))
  const handler = capture(async (req) => {
    const sent = await req.formData()
    const file = sent.get('file') as File
    return Response.json([sent.get('creatorToken'), file.name, file.type, await file.text()])
  })
  const response = await handler(new Request('http://localhost', { method: 'POST', headers: { cookie }, body: form }))
  expectEqual(await response.json(), ['secret', 'a.txt', 'text/plain', 'x'], 'form')
})

Deno.test('signing out deletes the session and the cookies', async () => {
  const session = await loadFunction(() => import('../validate-creator-session/index.ts'))
  const db = scheduleTables()
  db.moderator_sessions = [{ token: 'mod' }]
  const { data } = await session(db, 'ann', { action: 'logout', token: 'ann', moderatorToken: 'mod' })
  expectEqual(data, { ok: true, token: '', moderatorToken: '' }, 'answer')
  expectEqual(db.creator_sessions.some((row) => row.token === 'ann'), false, 'session')
  expectEqual(db.moderator_sessions, [], 'moderator session')
  const out = await capture(() => Response.json(data), 'session')(new Request('http://localhost', { headers: wanted }))
  expectEqual(out.headers.getSetCookie().map((value) => value.split('; ')[2]), ['Max-Age=0', 'Max-Age=0'], 'cookies')
})

Deno.test('a file link opens with its own short pass', async () => {
  const response = await echo(new Request('http://localhost', { headers: { ...wanted, cookie } }))
  const [session, pass] = (response.headers.get('x-dostup-files') || '').split(' ')
  expectEqual(session, marker, 'session')

  const link = `http://localhost/?creatorToken=${encodeURIComponent(pass)}`
  const files = captureServe(() => serveFiles((req) => Response.json(new URL(req.url).searchParams.get('creatorToken'))))
  expectEqual(await (await files(new Request(link))).json(), 'secret', 'file link')
  expectEqual((await (await echo(new Request(link))).json()).query, pass, 'other functions')
  expectEqual(await (await files(new Request(`${link}x`))).json(), `${pass}x`, 'broken pass')

  const now = Date.now
  Date.now = () => now() - 3 * 60 * 60 * 1000
  const old = await issueFilePass('secret')
  Date.now = now
  const expired = await files(new Request(`http://localhost/?creatorToken=${encodeURIComponent(old)}`))
  expectEqual(await expired.json(), old, 'expired pass')
})
