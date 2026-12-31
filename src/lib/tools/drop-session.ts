import { hkdf } from '@noble/hashes/hkdf'
import { sha256 } from '@noble/hashes/sha2'
import { schnorr, hashes } from '@noble/secp256k1'
import { bytesToHex, concatBytes, fromUtf8, hexToBytes, randomBytes, utf8, zeroize } from '@/lib/tools/bytes'
import { decapsulateHybrid, encapsulateHybrid, generateHybridKem, type HybridKemPublic } from '@/lib/tools/pq'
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
  communitySeeder: boolean
  seeding: 'Seeding' | 'Needs seeding' | 'Downloading' | 'Complete' | 'Idle'
}

export type DropArchive = {
  meta: { name: string; type: string; size: number }
  chunks: Uint8Array[]
  hash: string
}

type SignalPayload = {
  type: string
  from?: string
  to?: string
  sdp?: RTCSessionDescriptionInit
  candidate?: RTCIceCandidateInit
  role?: string
  community?: boolean
  swarm?: boolean
  index?: number
  capability?: string
  expiresAt?: number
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

export async function archiveFromBytes(name: string, bytes: Uint8Array, secret: Uint8Array): Promise<DropArchive> {
  const meta = { name, type: 'application/octet-stream', size: bytes.length }
  const chunks: Uint8Array[] = [encryptDropChunk(secret, 0, false, utf8(JSON.stringify(meta)))]
  const plainParts: Uint8Array[] = [utf8(JSON.stringify(meta))]
  let index = 1
  for (let offset = 0; offset < bytes.length; offset += DROP_CHUNK) {
    const chunk = bytes.subarray(offset, Math.min(bytes.length, offset + DROP_CHUNK))
    plainParts.push(chunk)
    chunks.push(encryptDropChunk(secret, index, false, chunk))
    index += 1
  }
  const hash = hashBytes(concatBytes(...plainParts))
  chunks.push(encryptDropChunk(secret, index, true, utf8(hash)))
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

export function archiveFromCipherChunks(chunks: Uint8Array[], secret: Uint8Array): { archive: DropArchive; file: { name: string; type: string; bytes: Uint8Array } } {
  if (chunks.length < 2) throw new Error('The drop is incomplete.')
  const meta = JSON.parse(fromUtf8(decryptDropChunk(secret, 0, false, chunks[0]!))) as DropArchive['meta']
  const plainParts: Uint8Array[] = [utf8(JSON.stringify(meta))]
  const body: Uint8Array[] = []
  for (let i = 1; i < chunks.length - 1; i++) {
    const plain = decryptDropChunk(secret, i, false, chunks[i]!)
    body.push(plain)
    plainParts.push(plain)
  }
  const hash = fromUtf8(decryptDropChunk(secret, chunks.length - 1, true, chunks[chunks.length - 1]!))
  const digest = hashBytes(concatBytes(...plainParts))
  if (digest !== hash) throw new Error('The drop failed its integrity check.')
  return { archive: { meta, chunks, hash }, file: { name: meta.name, type: meta.type, bytes: concatBytes(...body) } }
}

type SessionOpts = {
  sessionId: string
  secret?: Uint8Array
  seedSecret?: Uint8Array
  relays: string[]
  stun: string[]
  swarm: boolean
  community?: boolean
  role: 'seed' | 'receive' | 'watch' | 'upload' | 'hold'
  archive?: DropArchive
  capability?: string
  expiresAt?: number
  forget?: boolean
  store?: boolean
  infoHash?: string
  onHealth: (health: DropHealth) => void
  onComplete?: (file: { name: string; type: string; bytes: Uint8Array }) => void
  onArchive?: (archive: DropArchive, capability?: string, expiresAt?: number) => void
}

type PeerLink = {
  pc: RTCPeerConnection
  channel: RTCDataChannel | null
  remote: string
  key: Uint8Array
  pendingIce: RTCIceCandidateInit[]
  kem: ReturnType<typeof generateHybridKem>
  session: Uint8Array | null
  peerKem: HybridKemPublic | null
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
    communitySeeder: false,
    seeding: opts.role === 'receive' ? 'Downloading' : opts.role === 'watch' ? 'Needs seeding' : opts.archive || opts.role === 'hold' ? 'Seeding' : 'Idle'
  }
  const emit = () => opts.onHealth({ ...health })
  const keys = [opts.secret, opts.seedSecret].filter((key): key is Uint8Array => Boolean(key))
  const presence = presenceKey(keys[0] ?? randomBytes(32))
  const seenSeed = new Map<string, { at: number; community: boolean; key: Uint8Array }>()
  const seenPeer = new Map<string, number>()
  const links = new Map<string, PeerLink>()
  const incoming = new Map<string, Uint8Array[]>()
  let relay: RelayHandle | null = null
  let closed = false
  let burned = false
  const started = Date.now()
  let transferred = 0
  let archive = opts.archive
  // The Nostr signing key is derived from the share secret, so every holder of
  // that secret would otherwise look like the same peer. Route offers by a
  // per-tab id carried inside the encrypted payload.
  const selfId = bytesToHex(randomBytes(8))

  const publish = (payload: SignalPayload, key: Uint8Array) => {
    if (!relay) return
    const nostr = presenceKey(key)
    relay.publish(signNostrEvent(nostr.secret, nostr.pubkey, DROP_KIND, [['d', opts.sessionId]], encryptSignal(key, { ...payload, from: selfId })))
  }

  const publishAll = (payload: SignalPayload) => {
    for (const key of keys) publish(payload, key)
  }

  const refreshPresence = () => {
    const now = Date.now()
    for (const [id, row] of seenSeed) if (now - row.at > 15000) seenSeed.delete(id)
    for (const [id, at] of seenPeer) if (now - at > 15000) seenPeer.delete(id)
    health.seeders = seenSeed.size + (archive && opts.role !== 'watch' && opts.role !== 'receive' ? 1 : 0)
    health.peers = seenPeer.size
    health.communitySeeder = [...seenSeed.values()].some(row => row.community) || Boolean(opts.community && archive)
    if (health.seeding !== 'Complete' && health.seeding !== 'Downloading') {
      health.seeding = health.seeders > 0 ? 'Seeding' : 'Needs seeding'
    }
    if (opts.role === 'watch') health.seeding = health.seeders > 0 ? 'Seeding' : 'Needs seeding'
    health.relaysReachable = relay?.openCount() ?? 0
    emit()
  }

  const iceServers = opts.stun.map(urls => ({ urls }))

  const waitForIce = (pc: RTCPeerConnection) =>
    new Promise<void>(resolve => {
      if (pc.iceGatheringState === 'complete') {
        resolve()
        return
      }
      const timer = window.setTimeout(() => resolve(), 2500)
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') {
          window.clearTimeout(timer)
          resolve()
        }
      })
    })

  const sendChunks = (channel: RTCDataChannel, from = 0) => {
    if (!archive) return
    channel.send(JSON.stringify({ type: 'meta', count: archive.chunks.length }))
    for (let i = from; i < archive.chunks.length; i++) {
      const packet = archive.chunks[i]!
      const framed = new Uint8Array(4 + packet.length)
      framed[0] = (i >>> 24) & 0xff
      framed[1] = (i >>> 16) & 0xff
      framed[2] = (i >>> 8) & 0xff
      framed[3] = i & 0xff
      framed.set(packet, 4)
      channel.send(framed)
    }
  }

  const finishReceive = (chunks: Uint8Array[]) => {
    if (!opts.secret) return
    try {
      const opened = archiveFromCipherChunks(chunks, opts.secret)
      health.chunksVerified = chunks.length
      health.seeding = opts.swarm ? 'Seeding' : 'Complete'
      archive = opened.archive
      opts.onComplete?.(opened.file)
      if (opts.swarm) {
        opts.role = 'seed'
      } else if (!opts.swarm) {
        burned = true
      }
      emit()
    } catch {
      health.nat = 'failed'
      emit()
    }
  }

  const attachChannel = (link: PeerLink, channel: RTCDataChannel, asHolder: boolean) => {
    link.channel = channel
    channel.binaryType = 'arraybuffer'
    const chunks: Uint8Array[] = []
    let expect = 0
    let holdCapability = opts.capability
    let holdExpiry = opts.expiresAt
    const beginTransfer = () => {
      if (!link.session) return
      if (opts.role === 'upload' && opts.forget) {
        channel.send(JSON.stringify({ type: 'forget', capability: opts.capability }))
        return
      }
      if (opts.role === 'upload' && archive) {
        channel.send(JSON.stringify({ type: 'hold', count: archive.chunks.length, capability: opts.capability, expiresAt: opts.expiresAt, store: Boolean(opts.store), infoHash: opts.infoHash }))
        sendChunks(channel)
        return
      }
      if (asHolder && archive) sendChunks(channel)
      if (!asHolder) channel.send(JSON.stringify({ type: 'ready' }))
    }
    channel.onopen = () => {
      health.peerConnected = true
      health.nat = 'direct'
      emit()
      channel.send(
        JSON.stringify({
          type: 'pq-hello',
          pub: { x25519: bytesToHex(link.kem.publicKey.x25519), mlkem: bytesToHex(link.kem.publicKey.mlkem) }
        })
      )
    }
    channel.onmessage = message => {
      if (typeof message.data === 'string') {
        try {
          const control = JSON.parse(message.data) as {
            type?: string
            index?: number
            count?: number
            capability?: string
            expiresAt?: number
            pub?: { x25519: string; mlkem: string }
            cipher?: { x25519: string; mlkem: string }
          }
          if (control.type === 'pq-hello' && control.pub) {
            const x = hexToBytes(control.pub.x25519)
            const m = hexToBytes(control.pub.mlkem)
            if (!x || !m) return
            link.peerKem = { x25519: x, mlkem: m }
            if (!asHolder && !link.session) {
              const sealed = encapsulateHybrid(link.peerKem)
              link.session = sealed.shared
              channel.send(
                JSON.stringify({
                  type: 'pq-reply',
                  cipher: { x25519: bytesToHex(sealed.cipher.x25519), mlkem: bytesToHex(sealed.cipher.mlkem) }
                })
              )
              beginTransfer()
            }
            return
          }
          if (control.type === 'pq-reply' && control.cipher && !link.session) {
            const x = hexToBytes(control.cipher.x25519)
            const m = hexToBytes(control.cipher.mlkem)
            if (!x || !m) return
            link.session = decapsulateHybrid(link.kem.secretKey, link.kem.publicKey, { x25519: x, mlkem: m })
            beginTransfer()
            return
          }
          if (!link.session) return
          if (control.type === 'meta' && typeof control.count === 'number') expect = control.count
          if (control.type === 'want' && typeof control.index === 'number' && archive?.chunks[control.index]) {
            const packet = archive.chunks[control.index]!
            const framed = new Uint8Array(4 + packet.length)
            framed[0] = (control.index >>> 24) & 0xff
            framed[1] = (control.index >>> 16) & 0xff
            framed[2] = (control.index >>> 8) & 0xff
            framed[3] = control.index & 0xff
            framed.set(packet, 4)
            channel.send(framed)
          }
          if (control.type === 'hold' && opts.role === 'hold') {
            expect = control.count ?? 0
            holdCapability = control.capability
            holdExpiry = control.expiresAt
            incoming.set(link.remote, [])
          }
          if (control.type === 'ready' && asHolder && archive) sendChunks(channel)
        } catch {
          // Ignore a malformed control frame.
        }
        return
      }
      const framed = new Uint8Array(message.data as ArrayBuffer)
      if (framed.length < 5) return
      const index = ((framed[0]! << 24) | (framed[1]! << 16) | (framed[2]! << 8) | framed[3]!) >>> 0
      const packet = framed.subarray(4)
      transferred += packet.length
      health.throughputBps = Math.round((transferred * 1000) / Math.max(1, Date.now() - started))
      if (opts.role === 'hold') {
        const held = incoming.get(link.remote) ?? []
        held[index] = packet
        incoming.set(link.remote, held)
        health.chunksVerified = held.filter(Boolean).length
        if (expect > 1 && held.filter(Boolean).length === expect) {
          archive = { meta: { name: 'held.lepdrop', type: 'application/octet-stream', size: held.reduce((sum, chunk) => sum + chunk.length, 0) }, chunks: held, hash: '' }
          opts.onArchive?.(archive, holdCapability, holdExpiry)
          health.seeding = 'Seeding'
        }
        emit()
        return
      }
      if (!opts.secret) return
      let final = false
      try {
        decryptDropChunk(opts.secret, index, false, packet)
      } catch {
        try {
          decryptDropChunk(opts.secret, index, true, packet)
          final = true
        } catch {
          health.nat = 'failed'
          emit()
          return
        }
      }
      chunks[index] = packet
      if (final) expect = index + 1
      health.chunksVerified = chunks.filter(Boolean).length
      emit()
      if (expect > 1 && chunks.filter(Boolean).length === expect) {
        finishReceive(chunks)
        if (!opts.swarm) channel.close()
      }
    }
  }

  const ensurePeer = (remote: string, key: Uint8Array, offerer: boolean) => {
    const existing = links.get(remote)
    if (existing) return existing
    const pc = new RTCPeerConnection({ iceServers })
    const link: PeerLink = { pc, channel: null, remote, key, pendingIce: [], kem: generateHybridKem(), session: null, peerKem: null }
    links.set(remote, link)
    pc.onicecandidate = event => {
      if (event.candidate) publish({ type: 'ice', to: remote, candidate: event.candidate.toJSON() }, key)
    }
    pc.onconnectionstatechange = () => {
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
    pc.ondatachannel = event => attachChannel(link, event.channel, opts.role === 'seed' || opts.role === 'hold' || Boolean(archive))
    if (offerer) {
      const channel = pc.createDataChannel('drop', { ordered: true })
      attachChannel(link, channel, false)
      void pc.createOffer().then(async offer => {
        await pc.setLocalDescription(offer)
        await waitForIce(pc)
        const local = pc.localDescription
        if (local) publish({ type: 'offer', to: remote, sdp: local }, key)
      })
    }
    return link
  }

  const tryDecrypt = (event: NostrEvent): { payload: SignalPayload; key: Uint8Array } | null => {
    for (const key of keys) {
      try {
        return { payload: decryptSignal(key, event.content) as SignalPayload, key }
      } catch {
        // Try the other capability.
      }
    }
    return null
  }

  const onEvent = (event: NostrEvent) => {
    const opened = tryDecrypt(event)
    if (!opened) return
    const { payload, key } = opened
    if (payload.from === selfId) return
    if (payload.to && payload.to !== selfId) return
    try {
      if (payload.type === 'presence') {
        if (payload.role === 'seed') seenSeed.set(payload.from || event.pubkey, { at: Date.now(), community: Boolean(payload.community), key })
        else seenPeer.set(payload.from || event.pubkey, Date.now())
        refreshPresence()
        if (opts.role === 'receive' && payload.role === 'seed' && payload.from) {
          ensurePeer(payload.from, key, true)
        }
        if (opts.role === 'upload' && payload.role === 'seed' && payload.from) {
          ensurePeer(payload.from, key, true)
        }
        return
      }
      if (!payload.from) return
      if (payload.type === 'offer' && payload.sdp) {
        const link = ensurePeer(payload.from, key, false)
        if (!link.pc.currentRemoteDescription) {
          void link.pc.setRemoteDescription(payload.sdp).then(async () => {
            for (const candidate of link.pendingIce.splice(0)) void link.pc.addIceCandidate(candidate)
            const answer = await link.pc.createAnswer()
            await link.pc.setLocalDescription(answer)
            await waitForIce(link.pc)
            const local = link.pc.localDescription
            if (local) publish({ type: 'answer', to: payload.from, sdp: local }, key)
          })
        }
      }
      if (payload.type === 'answer' && payload.sdp) {
        const link = links.get(payload.from)
        if (link && !link.pc.currentRemoteDescription) {
          void link.pc.setRemoteDescription(payload.sdp).then(() => {
            for (const candidate of link.pendingIce.splice(0)) void link.pc.addIceCandidate(candidate)
          })
        }
      }
      if (payload.type === 'ice' && payload.candidate) {
        const link = links.get(payload.from)
        if (!link) return
        if (!link.pc.remoteDescription) link.pendingIce.push(payload.candidate)
        else void link.pc.addIceCandidate(payload.candidate)
      }
    } catch {
      // Encrypted signaling from another share fails closed.
    }
  }

  relay = openRelays(opts.relays, opts.sessionId, onEvent, refreshPresence)

  const beat = window.setInterval(() => {
    if (closed) return
    const role = opts.role === 'receive' || opts.role === 'watch' ? 'peer' : 'seed'
    if (opts.role !== 'watch') publishAll({ type: 'presence', role, swarm: opts.swarm, community: opts.community })
    refreshPresence()
    if (opts.role === 'receive' || opts.role === 'upload') {
      for (const [id, row] of seenSeed) {
        if (!links.has(id)) ensurePeer(id, row.key, true)
      }
    }
  }, 4000)
  if (opts.role !== 'watch') publishAll({ type: 'presence', role: opts.role === 'receive' ? 'peer' : 'seed', swarm: opts.swarm, community: opts.community })

  emit()

  return {
    health: () => health,
    archive: () => archive,
    close() {
      closed = true
      window.clearInterval(beat)
      relay?.close()
      for (const link of links.values()) link.pc.close()
      if (opts.secret) zeroize(opts.secret)
      if (opts.seedSecret) zeroize(opts.seedSecret)
      zeroize(presence.secret)
    },
    burned: () => burned
  }
}

export function newSessionId(): string {
  return bytesToHex(randomBytes(8))
}

void DROP_CHUNK
