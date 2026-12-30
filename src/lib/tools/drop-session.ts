import { hkdf } from '@noble/hashes/hkdf'
import { sha256 } from '@noble/hashes/sha2'
import { schnorr, hashes } from '@noble/secp256k1'
import { bytesToHex, concatBytes, fromUtf8, randomBytes, utf8, zeroize } from '@/lib/tools/bytes'
import {
  DROP_CHUNK,
  decryptDropChunk,
  decryptSignal,
  encryptDropChunk,
  encryptSignal,
  hashBytes
} from '@/lib/tools/drop-crypto'
import { DROP_KIND, openRelays, signNostrEvent, type NostrEvent, type RelayHandle } from '@/lib/tools/nostr-signal'

hashes.sha256 = (message => sha256(message)) as typeof hashes.sha256

export type DropHealth = {
  relaysReachable: number
  peerConnected: boolean
  nat: 'direct' | 'failed' | 'waiting'
  throughputBps: number
  chunksVerified: number
  seeders: number
  peers: number
  seeding: 'Seeding' | 'Needs seeding' | 'Downloading' | 'Complete' | 'Idle'
}

export type DropArchive = {
  meta: { name: string; type: string; size: number }
  chunks: Uint8Array[]
  hash: string
}

function presenceKey(secret: Uint8Array): { secret: Uint8Array; pubkey: string } {
  const derived = hkdf(sha256, secret, undefined, utf8('leprechaun-drop-presence'), 32)
  return { secret: derived, pubkey: bytesToHex(schnorr.getPublicKey(derived)) }
}

export function packDropArchive(archive: DropArchive): Uint8Array {
  const meta = utf8(JSON.stringify(archive.meta))
  const parts = [utf8('LEPDROP1'), new Uint8Array([(meta.length >>> 8) & 0xff, meta.length & 0xff]), meta]
  for (const chunk of archive.chunks) {
    parts.push(new Uint8Array([(chunk.length >>> 24) & 0xff, (chunk.length >>> 16) & 0xff, (chunk.length >>> 8) & 0xff, chunk.length & 0xff]), chunk)
  }
  parts.push(utf8(archive.hash))
  return concatBytes(...parts)
}

export function unpackDropArchive(blob: Uint8Array): DropArchive {
  if (fromUtf8(blob.subarray(0, 8)) !== 'LEPDROP1') throw new Error('Not a drop archive.')
  const metaLen = (blob[8]! << 8) | blob[9]!
  const meta = JSON.parse(fromUtf8(blob.subarray(10, 10 + metaLen))) as DropArchive['meta']
  let offset = 10 + metaLen
  const chunks: Uint8Array[] = []
  while (offset + 4 <= blob.length - 64) {
    const length = ((blob[offset]! << 24) | (blob[offset + 1]! << 16) | (blob[offset + 2]! << 8) | blob[offset + 3]!) >>> 0
    offset += 4
    chunks.push(blob.subarray(offset, offset + length))
    offset += length
  }
  const hash = fromUtf8(blob.subarray(blob.length - 64))
  return { meta, chunks, hash }
}

export async function archiveFromFile(file: File, secret: Uint8Array): Promise<DropArchive> {
  const meta = { name: file.name, type: file.type || 'application/octet-stream', size: file.size }
  const chunks: Uint8Array[] = [encryptDropChunk(secret, 0, false, utf8(JSON.stringify(meta)))]
  const reader = file.stream().getReader()
  let index = 1
  const plainParts: Uint8Array[] = [utf8(JSON.stringify(meta))]
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const chunk = value instanceof Uint8Array ? value : new Uint8Array(value)
    plainParts.push(chunk)
    chunks.push(encryptDropChunk(secret, index, false, chunk))
    index += 1
  }
  const hash = hashBytes(concatBytes(...plainParts))
  chunks.push(encryptDropChunk(secret, index, true, utf8(hash)))
  return { meta, chunks, hash }
}

type SessionOpts = {
  sessionId: string
  secret: Uint8Array
  relays: string[]
  stun: string[]
  swarm: boolean
  archive?: DropArchive
  onHealth: (health: DropHealth) => void
  onComplete?: (file: { name: string; type: string; bytes: Uint8Array }) => void
}

export function startDropSession(opts: SessionOpts) {
  const health: DropHealth = {
    relaysReachable: 0,
    peerConnected: false,
    nat: 'waiting',
    throughputBps: 0,
    chunksVerified: 0,
    seeders: 0,
    peers: 0,
    seeding: opts.archive ? 'Seeding' : 'Downloading'
  }
  const emit = () => opts.onHealth({ ...health })
  const presence = presenceKey(opts.secret)
  const seen = new Map<string, number>()
  let relay: RelayHandle | null = null
  let pc: RTCPeerConnection | null = null
  let closed = false
  const started = Date.now()
  let transferred = 0

  const publish = (payload: unknown, key = opts.secret, nostr = presence) => {
    if (!relay) return
    relay.publish(signNostrEvent(nostr.secret, nostr.pubkey, DROP_KIND, [['d', opts.sessionId]], encryptSignal(key, payload)))
  }

  const refreshPresence = () => {
    const now = Date.now()
    for (const [id, at] of seen) if (now - at > 15000) seen.delete(id)
    health.seeders = [...seen.keys()].length + (opts.archive ? 1 : 0)
    health.peers = seen.size
    if (health.seeding !== 'Complete' && health.seeding !== 'Downloading') {
      health.seeding = health.seeders > 0 ? 'Seeding' : 'Needs seeding'
    }
    emit()
  }

  const onEvent = (event: NostrEvent) => {
    try {
      const payload = decryptSignal(opts.secret, event.content) as {
        type: string
        sdp?: RTCSessionDescriptionInit
        candidate?: RTCIceCandidateInit
        role?: string
      }
      if (payload.type === 'presence') {
        seen.set(event.pubkey, Date.now())
        refreshPresence()
        return
      }
      if (!pc) return
      if (payload.type === 'offer' && payload.sdp && !pc.currentRemoteDescription) {
        void pc.setRemoteDescription(payload.sdp).then(async () => {
          const answer = await pc!.createAnswer()
          await pc!.setLocalDescription(answer)
          publish({ type: 'answer', sdp: answer })
        })
      }
      if (payload.type === 'answer' && payload.sdp) void pc.setRemoteDescription(payload.sdp)
      if (payload.type === 'ice' && payload.candidate) void pc.addIceCandidate(payload.candidate)
    } catch {
      // Encrypted signaling from another share fails closed.
    }
  }

  relay = openRelays(opts.relays, opts.sessionId, onEvent)
  const probe = () => {
    health.relaysReachable = opts.relays.length
    emit()
  }
  probe()

  const beat = window.setInterval(() => {
    if (closed) return
    publish({ type: 'presence', role: opts.archive ? 'seed' : 'peer', swarm: opts.swarm })
    refreshPresence()
  }, 4000)
  publish({ type: 'presence', role: opts.archive ? 'seed' : 'peer', swarm: opts.swarm })

  const attachChannel = (channel: RTCDataChannel) => {
    channel.binaryType = 'arraybuffer'
    const incoming: Uint8Array[] = []
    let meta: DropArchive['meta'] | null = opts.archive?.meta ?? null
    let expect = 0
    channel.onopen = () => {
      health.peerConnected = true
      health.nat = 'direct'
      if (!opts.archive) health.seeding = 'Downloading'
      emit()
      if (opts.archive) {
        for (const chunk of opts.archive.chunks) channel.send(chunk)
      }
    }
    channel.onmessage = message => {
      const packet = new Uint8Array(message.data as ArrayBuffer)
      let plain: Uint8Array | null = null
      let final = false
      try {
        plain = decryptDropChunk(opts.secret, expect, false, packet)
      } catch {
        try {
          plain = decryptDropChunk(opts.secret, expect, true, packet)
          final = true
        } catch {
          health.nat = 'failed'
          emit()
          return
        }
      }
      health.chunksVerified += 1
      transferred += packet.length
      health.throughputBps = Math.round((transferred * 1000) / Math.max(1, Date.now() - started))
      if (expect === 0) meta = JSON.parse(fromUtf8(plain)) as DropArchive['meta']
      else if (!final) incoming.push(plain)
      if (final && meta) {
        const bytes = concatBytes(...incoming)
        const digest = hashBytes(concatBytes(utf8(JSON.stringify(meta)), bytes))
        if (digest !== fromUtf8(plain)) {
          health.nat = 'failed'
          emit()
          return
        }
        health.seeding = opts.swarm ? 'Seeding' : 'Complete'
        opts.onComplete?.({ name: meta.name, type: meta.type, bytes })
        if (!opts.swarm) {
          channel.close()
        } else {
          opts.archive = { meta, chunks: opts.archive?.chunks ?? [], hash: fromUtf8(plain) }
        }
      }
      expect += 1
      emit()
    }
  }

  pc = new RTCPeerConnection({ iceServers: opts.stun.map(urls => ({ urls })) })
  pc.onicecandidate = event => {
    if (event.candidate) publish({ type: 'ice', candidate: event.candidate })
  }
  pc.onconnectionstatechange = () => {
    if (!pc) return
    if (pc.connectionState === 'connected') {
      health.peerConnected = true
      health.nat = 'direct'
    }
    if (pc.connectionState === 'failed') {
      health.nat = 'failed'
      health.peerConnected = false
    }
    emit()
  }
  pc.ondatachannel = event => attachChannel(event.channel)

  if (opts.archive) {
    const channel = pc.createDataChannel('drop', { ordered: true })
    attachChannel(channel)
    void pc.createOffer().then(async offer => {
      await pc!.setLocalDescription(offer)
      publish({ type: 'offer', sdp: offer })
    })
    const offerTimer = window.setInterval(() => {
      if (pc?.localDescription) publish({ type: 'offer', sdp: pc.localDescription })
    }, 2500)
    window.setTimeout(() => window.clearInterval(offerTimer), 60000)
  }

  emit()

  return {
    health: () => health,
    close() {
      closed = true
      window.clearInterval(beat)
      relay?.close()
      pc?.close()
      zeroize(opts.secret)
      zeroize(presence.secret)
    }
  }
}

export function newSessionId(): string {
  return bytesToHex(randomBytes(8))
}

void DROP_CHUNK
