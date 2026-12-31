import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { decodeSeedCapability, encodeInboxCapability, fromHex, hex, random } from './crypto.mjs'
import { DEFAULT_RELAYS, DEFAULT_STUN } from './nostr.mjs'
import { startSeedPeer } from './peer.mjs'
import { mirrorShare, readMirrorConfig, unmirrorShare } from './qbt-mirror.mjs'
import { openStore } from './store.mjs'

const dataDir = process.env.SEEDER_DATA_DIR || join(homedir(), 'leprechaun-seeder', 'data')
const quotaBytes = Number(process.env.SEEDER_QUOTA_BYTES || 2 * 1024 * 1024 * 1024)
const maxFileBytes = Number(process.env.SEEDER_MAX_FILE_BYTES || 100 * 1024 * 1024)
const maxExpiryMs = Number(process.env.SEEDER_MAX_EXPIRY_MS || 7 * 24 * 60 * 60 * 1000)
const statusPort = Number(process.env.SEEDER_STATUS_PORT || 8741)
const relays = (process.env.SEEDER_RELAYS || DEFAULT_RELAYS.join(',')).split(',').map(item => item.trim()).filter(Boolean)
const stun = (process.env.SEEDER_STUN || DEFAULT_STUN.join(',')).split(',').map(item => item.trim()).filter(Boolean)
const socks = process.env.SEEDER_TOR_SOCKS || ''
const mirror = readMirrorConfig()

mkdirSync(dataDir, { recursive: true, mode: 0o700 })
const inboxPath = join(dataDir, 'inbox.json')
if (!existsSync(inboxPath)) {
  writeFileSync(inboxPath, JSON.stringify({ sessionId: hex(random(8)), secret: hex(random(32)) }), { mode: 0o600 })
}
const inbox = JSON.parse(readFileSync(inboxPath, 'utf8'))
const inboxSecret = fromHex(inbox.secret)

const store = openStore(dataDir, { quotaBytes, maxFileBytes, maxExpiryMs })
const peers = new Map()
let held = 0
let served = 0

function packChunks(chunks) {
  const parts = [Buffer.from('LEPDROP1')]
  for (const chunk of chunks) {
    const header = Buffer.alloc(4)
    header.writeUInt32BE(chunk.length, 0)
    parts.push(header, Buffer.from(chunk))
  }
  return Buffer.concat(parts)
}

function unpackChunks(bytes) {
  if (bytes.subarray(0, 8).toString() !== 'LEPDROP1') throw new Error('not ciphertext')
  const chunks = []
  let offset = 8
  while (offset + 4 <= bytes.length) {
    const length = bytes.readUInt32BE(offset)
    offset += 4
    chunks.push(new Uint8Array(bytes.subarray(offset, offset + length)))
    offset += length
  }
  return { meta: { name: 'held.lepdrop', type: 'application/octet-stream', size: bytes.length }, chunks, hash: '' }
}

function seedShare(sessionId, seedSecret, archive) {
  peers.get(sessionId)?.close()
  const peer = startSeedPeer({
    sessionId,
    secret: seedSecret,
    relays,
    stun,
    socks,
    community: true,
    archive,
    role: 'seed',
    onServe() {
      served += 1
    }
  })
  peers.set(sessionId, peer)
}

function resume() {
  for (const row of store.list()) {
    if (!row.seedSecret) continue
    const blob = store.get(row.id)
    if (!blob) continue
    mirrorShare(mirror, row.id, blob.bytes)
    seedShare(row.id, fromHex(row.seedSecret), unpackChunks(blob.bytes))
  }
  held = store.list().length
}

startSeedPeer({
  sessionId: inbox.sessionId,
  secret: inboxSecret,
  relays,
  stun,
  socks,
  community: true,
  role: 'hold',
  onArchive(archive, capability, expiresAt) {
    const parsed = decodeSeedCapability(capability)
    if (!parsed) return
    const packed = packChunks(archive.chunks)
    store.put(parsed.sessionId, packed, Math.min(expiresAt || Date.now() + 24 * 60 * 60 * 1000, Date.now() + maxExpiryMs), hex(parsed.seedSecret))
    mirrorShare(mirror, parsed.sessionId, packed)
    seedShare(parsed.sessionId, parsed.seedSecret, archive)
    held = store.list().length
  },
  onForget(capability) {
    const parsed = decodeSeedCapability(capability)
    if (!parsed) return
    let current = null
    try {
      current = store.get(parsed.sessionId)
    } catch {
      return
    }
    if (!current || current.meta.seedSecret !== hex(parsed.seedSecret)) return
    peers.get(parsed.sessionId)?.close()
    peers.delete(parsed.sessionId)
    store.remove(parsed.sessionId)
    unmirrorShare(mirror, parsed.sessionId)
    held = store.list().length
  }
})

resume()

setInterval(() => {
  store.sweep()
  held = store.list().length
  console.log(`shares=${held} served=${served} bytes=${store.usage()}`)
}, 60_000).unref()

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  if (req.method === 'GET' && url.pathname === '/status') {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ shares: held, served, bytes: store.usage(), inbox: encodeInboxCapability(inbox.sessionId, inboxSecret) }))
    return
  }
  if (req.method === 'GET' && url.pathname === '/shares') {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(store.list().map(({ id, size, expiresAt, peers: count }) => ({ id, size, expiresAt, peers: count }))))
    return
  }
  if (req.method === 'DELETE' && url.pathname.startsWith('/shares/')) {
    const id = url.pathname.slice('/shares/'.length)
    peers.get(id)?.close()
    peers.delete(id)
    store.remove(id)
    unmirrorShare(mirror, id)
    held = store.list().length
    res.end('removed')
    return
  }
  res.statusCode = 404
  res.end('no')
})

server.listen(statusPort, '127.0.0.1', () => {
  console.log(`status=127.0.0.1:${statusPort}`)
  console.log(`inbox=${encodeInboxCapability(inbox.sessionId, inboxSecret)}`)
})
