import { getServiceKey } from './keys.ts'

const LIFETIME_MS = 2 * 60 * 60 * 1000
const PREFIX = 'file:'

async function passKey(): Promise<CryptoKey> {
  const secret = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`file-pass:${getServiceKey()}`))
  return await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function issueFilePass(token: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const text = new TextEncoder().encode(JSON.stringify({ token, until: Date.now() + LIFETIME_MS }))
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await passKey(), text))
  return PREFIX + btoa(String.fromCharCode(...iv, ...sealed)).replaceAll('+', '-').replaceAll('/', '_')
}

export async function readFilePass(pass: string): Promise<string | null> {
  if (!pass.startsWith(PREFIX)) return null
  try {
    const raw = atob(pass.slice(PREFIX.length).replaceAll('-', '+').replaceAll('_', '/'))
    const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0))
    const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await passKey(), bytes.slice(12))
    const { token, until } = JSON.parse(new TextDecoder().decode(text))
    return until > Date.now() ? token : null
  } catch {
    return null
  }
}
