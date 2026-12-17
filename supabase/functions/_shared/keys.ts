function readKey(currentName: string, legacyName: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(currentName) || '{}') as Record<string, string>
    const key = keys.default || Object.values(keys)[0]
    if (key) return key
  } catch {
    console.error(`${currentName} is not valid JSON`)
  }
  return Deno.env.get(legacyName) || ''
}

export function getServiceKey(): string {
  return readKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
}

export function getPublicKey(): string {
  return readKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')
}

export function isServiceRequest(req: Request): boolean {
  const key = getServiceKey()
  if (!key) return false
  const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  return bearer === key || req.headers.get('apikey') === key
}
