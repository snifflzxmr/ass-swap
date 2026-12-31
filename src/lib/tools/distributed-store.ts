export const PUBLIC_WEBTORRENT_TRACKERS = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.webtorrent.dev',
  'wss://tracker.btorrent.xyz'
] as const

export type StoreReference = {
  infoHash: string
  trackers: string[]
}

function allowedTracker(value: string): boolean {
  return value.startsWith('wss://') || value.startsWith('ws://127.0.0.1') || value.startsWith('ws://localhost')
}

export function trackersFor(custom: string): string[] {
  const value = custom.trim()
  if (!value) return [...PUBLIC_WEBTORRENT_TRACKERS]
  return [value]
}

export function encodeStoreFragment(ref: StoreReference): string {
  const infoHash = ref.infoHash.trim().toLowerCase()
  if (!/^[0-9a-f]{40}$/.test(infoHash)) throw new Error('Bad infohash.')
  const params = new URLSearchParams()
  for (const tracker of ref.trackers) {
    const value = tracker.trim()
    if (value) params.append('tr', value)
  }
  const query = params.toString()
  return query ? `lepstore1.${infoHash}?${query}` : `lepstore1.${infoHash}`
}

export function decodeStoreFragment(hash: string): StoreReference | null {
  const value = hash.startsWith('#') ? hash.slice(1) : hash
  if (!value.startsWith('lepstore1.')) return null
  const rest = value.slice('lepstore1.'.length)
  const split = rest.indexOf('?')
  const infoHash = (split === -1 ? rest : rest.slice(0, split)).toLowerCase()
  const query = split === -1 ? '' : rest.slice(split + 1)
  if (!/^[0-9a-f]{40}$/.test(infoHash)) return null
  const trackers = new URLSearchParams(query).getAll('tr').map(item => item.trim()).filter(Boolean)
  if (trackers.some(tracker => !allowedTracker(tracker))) return null
  return { infoHash, trackers: trackers.length ? trackers : [...PUBLIC_WEBTORRENT_TRACKERS] }
}

export function rawArchiveChunks(bytes: Uint8Array, chunkSize = 16 * 1024): Uint8Array[] {
  const chunks: Uint8Array[] = []
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(bytes.subarray(offset, Math.min(bytes.length, offset + chunkSize)))
  }
  if (!chunks.length) chunks.push(new Uint8Array())
  return chunks
}
