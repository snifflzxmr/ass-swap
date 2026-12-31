import { hashes, schnorr } from '@noble/secp256k1'
import { hmac } from '@noble/hashes/hmac'
import { sha256 } from '@noble/hashes/sha2'
import { bytesToHex, hexToBytes, randomBytes, utf8 } from '@/lib/tools/bytes'

hashes.sha256 = (message => sha256(message)) as typeof hashes.sha256
hashes.hmacSha256 = ((key, message) => hmac(sha256, key, message)) as typeof hashes.hmacSha256

export const DEFAULT_NOSTR_RELAYS = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://offchain.pub']
export const DEFAULT_STUN = ['stun:stun.cloudflare.com:3478', 'stun:stun.nextcloud.com:3478']
export const DROP_KIND = 25051

export type NostrEvent = {
  id: string
  pubkey: string
  created_at: number
  kind: number
  tags: string[][]
  content: string
  sig: string
}

export function newNostrKey(): { secret: Uint8Array; pubkey: string } {
  const secret = randomBytes(32)
  return { secret, pubkey: bytesToHex(schnorr.getPublicKey(secret)) }
}

export function signNostrEvent(secret: Uint8Array, pubkey: string, kind: number, tags: string[][], content: string): NostrEvent {
  const created_at = Math.floor(Date.now() / 1000)
  const payload = JSON.stringify([0, pubkey, created_at, kind, tags, content])
  const id = bytesToHex(sha256(utf8(payload)))
  const sig = bytesToHex(schnorr.sign(hexToBytes(id)!, secret))
  return { id, pubkey, created_at, kind, tags, content, sig }
}

export type RelayHandle = {
  close: () => void
  publish: (event: NostrEvent) => void
  openCount: () => number
}

export function openRelays(urls: string[], sessionId: string, onEvent: (event: NostrEvent) => void, onOpen?: () => void): RelayHandle {
  const sockets: WebSocket[] = []
  const sub = `drop-${sessionId}`
  for (const url of urls) {
    try {
      const socket = new WebSocket(url)
      sockets.push(socket)
      socket.addEventListener('open', () => {
        socket.send(JSON.stringify(['REQ', sub, { kinds: [DROP_KIND], '#d': [sessionId] }]))
        onOpen?.()
      })
      socket.addEventListener('message', message => {
        try {
          const data = JSON.parse(String(message.data)) as unknown
          if (!Array.isArray(data) || data[0] !== 'EVENT' || data[1] !== sub) return
          const event = data[2] as NostrEvent
          if (event?.kind === DROP_KIND) onEvent(event)
        } catch {
          // Ignore a malformed relay frame. Signaling stays encrypted.
        }
      })
    } catch {
      // A blocked relay is skipped. Other relays can still carry signaling.
    }
  }
  return {
    publish(event) {
      const frame = JSON.stringify(['EVENT', event])
      for (const socket of sockets) {
        if (socket.readyState === WebSocket.OPEN) socket.send(frame)
      }
    },
    openCount() {
      return sockets.filter(socket => socket.readyState === WebSocket.OPEN).length
    },
    close() {
      for (const socket of sockets) socket.close()
    }
  }
}
