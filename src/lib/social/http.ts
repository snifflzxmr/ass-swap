export class SocialError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

export function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(data, {
    status,
    headers: { 'cache-control': 'private, no-store', ...headers }
  })
}

export function assertBrowserWrite(request: Request): Response | null {
  const site = request.headers.get('sec-fetch-site')
  if (site === 'same-origin' || site === 'none') return null
  if (site) return json({ error: 'cross-site request refused' }, 403)
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (!origin || origin === 'null' || !host) return json({ error: 'cross-site request refused' }, 403)
  try {
    if (new URL(origin).host !== host) return json({ error: 'cross-site request refused' }, 403)
  } catch {
    return json({ error: 'cross-site request refused' }, 403)
  }
  return null
}

const hits = new Map<string, { n: number; resetAt: number }>()

/** In-memory limiter keyed by account, username, or fingerprint. Never keyed by IP. */
export function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  if (hits.size > 5000) {
    for (const [entryKey, entry] of hits) {
      if (now > entry.resetAt) hits.delete(entryKey)
    }
  }
  const entry = hits.get(key)
  if (!entry || now > entry.resetAt) {
    hits.set(key, { n: 1, resetAt: now + windowMs })
    return false
  }
  entry.n += 1
  return entry.n > max
}

export function looksLikeSeed(value: string): boolean {
  const words = value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 25 || words.length === 24 || words.length === 12) {
    return words.every(word => /^[a-z]+$/.test(word))
  }
  return /spend.?key|private.?key|mnemonic|seed phrase/i.test(value)
}

export function boundedText(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max + 1)
}

export function publicError(error: unknown): string {
  if (error instanceof SocialError) return error.message
  const message = error instanceof Error ? error.message : ''
  if (!message || message.length > 180) return 'Request failed.'
  if (/sql|sqlite|postgres|neon|econn|enoent|password_hash|database_url|postgres_url|secret|stack|https?:\/\/|\/tmp\/|\.sqlite/i.test(message)) {
    return 'Request failed.'
  }
  return message
}

export function wantsJson(request: Request): boolean {
  const accept = request.headers.get('accept') ?? ''
  const type = request.headers.get('content-type') ?? ''
  return type.includes('application/json') || accept.includes('application/json')
}

export async function readPayload(request: Request, maxBytes = 48_000): Promise<Record<string, string>> {
  const raw = await request.text()
  if (raw.length > maxBytes) throw new SocialError('That request is too large.', 413)
  if (!raw) return {}
  const type = request.headers.get('content-type') ?? ''
  if (type.includes('application/json')) {
    try {
      const parsed = JSON.parse(raw) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new SocialError('That request is not valid JSON.', 400)
      const out: Record<string, string> = {}
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (value == null) continue
        out[key] = String(value)
      }
      return out
    } catch (error) {
      if (error instanceof SocialError) throw error
      throw new SocialError('That request is not valid JSON.', 400)
    }
  }
  const params = new URLSearchParams(raw)
  const out: Record<string, string> = {}
  for (const [key, value] of params.entries()) {
    if (out[key] && !value) continue
    if (!out[key] || value) out[key] = value
  }
  return out
}
