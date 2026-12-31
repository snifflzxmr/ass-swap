import { isRawCid } from '@/lib/tools/cid'

export type StoreReference = {
  cid: string
  gateway: string
  infoHash: string
  tracker: string
}

function allowedGateway(value: string): boolean {
  return value.startsWith('https://') || value.startsWith('http://127.0.0.1') || value.startsWith('http://localhost')
}

function allowedTracker(value: string): boolean {
  return value.startsWith('wss://') || value.startsWith('ws://127.0.0.1') || value.startsWith('ws://localhost')
}

export function encodeStoreFragment(ref: StoreReference): string {
  if (!isRawCid(ref.cid)) throw new Error('Bad CID.')
  const params = new URLSearchParams()
  if (ref.gateway.trim()) params.set('gw', ref.gateway.trim().replace(/\/$/, ''))
  if (ref.infoHash.trim()) params.set('ih', ref.infoHash.trim().toLowerCase())
  if (ref.tracker.trim()) params.set('tr', ref.tracker.trim())
  const query = params.toString()
  return query ? `lepstore1.${ref.cid}?${query}` : `lepstore1.${ref.cid}`
}

export function decodeStoreFragment(hash: string): StoreReference | null {
  const value = hash.startsWith('#') ? hash.slice(1) : hash
  if (!value.startsWith('lepstore1.')) return null
  const rest = value.slice('lepstore1.'.length)
  const split = rest.indexOf('?')
  const cid = split === -1 ? rest : rest.slice(0, split)
  const query = split === -1 ? '' : rest.slice(split + 1)
  if (!isRawCid(cid)) return null
  const params = new URLSearchParams(query)
  const gateway = params.get('gw') || ''
  const infoHash = (params.get('ih') || '').toLowerCase()
  const tracker = params.get('tr') || ''
  if (gateway && !allowedGateway(gateway)) return null
  if (infoHash && !/^[0-9a-f]{40}$/.test(infoHash)) return null
  if (tracker && !allowedTracker(tracker)) return null
  return { cid, gateway, infoHash, tracker }
}

export function gatewayUrl(gateway: string, cid: string): string {
  return `${gateway.replace(/\/$/, '')}/ipfs/${cid}`
}

export async function fetchPinnedCiphertext(gateway: string, cid: string): Promise<Uint8Array> {
  const response = await fetch(gatewayUrl(gateway, cid), { cache: 'no-store' })
  if (!response.ok) throw new Error('The gateway did not return that CID.')
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length < 8 || new TextDecoder().decode(bytes.subarray(0, 8)) !== 'LEPVAULT') {
    throw new Error('The gateway returned something other than vault ciphertext.')
  }
  return bytes
}

export function rawArchiveChunks(bytes: Uint8Array, chunkSize = 16 * 1024): Uint8Array[] {
  const chunks: Uint8Array[] = []
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(bytes.subarray(offset, Math.min(bytes.length, offset + chunkSize)))
  }
  if (!chunks.length) chunks.push(new Uint8Array())
  return chunks
}
