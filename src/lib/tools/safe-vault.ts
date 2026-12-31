import { argon2idAsync } from '@noble/hashes/argon2'
import { xchacha20poly1305 } from '@noble/ciphers/chacha'
import { sha256 } from '@noble/hashes/sha2'
import { concatBytes, fromUtf8, randomBytes, readU32be, u32be, utf8, zeroize } from '@/lib/tools/bytes'
import { seedFromMnemonic } from '@/lib/paper-wallet/crypto'

export const SAFE_MAGIC = utf8('LEPVAULT')
export const SAFE_VERSION = 1
export const SAFE_MEMORY_KIB = 64 * 1024
export const SAFE_TIME = 3

export type SafeItemKind = 'note' | 'file' | 'photo' | 'video' | 'secret'

export type SafeSecret = {
  seed?: string
  spendKey?: string
  viewKey?: string
  address?: string
  notes?: string
}

export type SafeItem = {
  id: string
  kind: SafeItemKind
  name: string
  folder: string
  tags: string[]
  mime: string
  updatedAt: number
  bytes: Uint8Array
  secret?: SafeSecret
}

export type SafeIndexEntry = {
  id: string
  kind: SafeItemKind
  name: string
  folder: string
  tags: string[]
  mime: string
  size: number
  updatedAt: number
}

type PackedItem = SafeIndexEntry & { nonce: string; cipher: string }

export type SafeHealth = {
  format: string
  version: number
  memoryKiB: number
  time: number
  items: number
  weak: boolean
  status: 'Locked' | 'Healthy' | 'Tampered' | 'Truncated' | 'Wrong key'
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

function unhex(value: string): Uint8Array {
  const out = new Uint8Array(value.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16)
  return out
}

async function derive(passphrase: string, keyfile: Uint8Array | null, salt: Uint8Array, memory: number, time: number) {
  const material = keyfile ? concatBytes(utf8(passphrase), keyfile) : utf8(passphrase)
  return argon2idAsync(material, salt, { t: time, m: memory, p: 1, dkLen: 32 })
}

function seal(key: Uint8Array, plain: Uint8Array, aad: Uint8Array): { nonce: Uint8Array; cipher: Uint8Array } {
  const nonce = randomBytes(24)
  return { nonce, cipher: xchacha20poly1305(key, nonce, aad).encrypt(plain) }
}

function open(key: Uint8Array, nonce: Uint8Array, cipher: Uint8Array, aad: Uint8Array): Uint8Array {
  return xchacha20poly1305(key, nonce, aad).decrypt(cipher)
}

export function validateMoneroSeed(seed: string): string | null {
  try {
    const words = seed.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (words.length !== 25) return 'A Monero seed has 25 words.'
    seedFromMnemonic(words)
    return null
  } catch (caught) {
    return caught instanceof Error ? caught.message : 'That seed is not valid.'
  }
}

export async function createSafe(passphrase: string, keyfile: Uint8Array | null, items: SafeItem[]): Promise<Uint8Array> {
  const salt = randomBytes(16)
  const master = await derive(passphrase, keyfile, salt, SAFE_MEMORY_KIB, SAFE_TIME)
  try {
    const packed: PackedItem[] = []
    for (const item of items) {
      const itemKey = randomBytes(32)
      const payload = utf8(JSON.stringify({ secret: item.secret ?? null, data: hex(item.bytes) }))
      const sealed = seal(itemKey, payload, utf8(item.id))
      const wrapped = seal(master, itemKey, utf8(`wrap:${item.id}`))
      packed.push({
        id: item.id,
        kind: item.kind,
        name: item.name,
        folder: item.folder,
        tags: item.tags,
        mime: item.mime,
        size: item.bytes.length,
        updatedAt: item.updatedAt,
        nonce: hex(concatBytes(wrapped.nonce, sealed.nonce, wrapped.cipher)),
        cipher: hex(sealed.cipher)
      })
      zeroize(itemKey)
    }
    const index = seal(master, utf8(JSON.stringify(packed)), utf8('index'))
    const header = concatBytes(SAFE_MAGIC, Uint8Array.of(SAFE_VERSION), u32be(SAFE_MEMORY_KIB), u32be(SAFE_TIME), salt, index.nonce, u32be(index.cipher.length), index.cipher)
    const mac = sha256(concatBytes(header, master))
    return concatBytes(header, mac)
  } finally {
    zeroize(master)
  }
}

export function inspectSafe(blob: Uint8Array): SafeHealth {
  const base: SafeHealth = { format: 'LEPVAULT', version: 0, memoryKiB: 0, time: 0, items: 0, weak: true, status: 'Truncated' }
  if (blob.length < 8 + 1 + 8 + 16 + 24 + 4 + 32) return base
  if (fromUtf8(blob.subarray(0, 8)) !== 'LEPVAULT') return { ...base, format: 'unknown', status: 'Tampered' }
  const version = blob[8]!
  const memoryKiB = readU32be(blob, 9)
  const time = readU32be(blob, 13)
  return {
    format: 'LEPVAULT',
    version,
    memoryKiB,
    time,
    items: 0,
    weak: version !== SAFE_VERSION || memoryKiB < SAFE_MEMORY_KIB || time < SAFE_TIME,
    status: 'Locked'
  }
}

export async function unlockSafe(blob: Uint8Array, passphrase: string, keyfile: Uint8Array | null): Promise<{ items: SafeItem[]; health: SafeHealth }> {
  const health = inspectSafe(blob)
  if (health.status === 'Truncated' || health.format !== 'LEPVAULT') throw new Error(health.status === 'Truncated' ? 'Truncated' : 'Tampered')
  const salt = blob.subarray(17, 33)
  const indexNonce = blob.subarray(33, 57)
  const indexLen = readU32be(blob, 57)
  const indexStart = 61
  const indexEnd = indexStart + indexLen
  if (blob.length < indexEnd + 32) throw new Error('Truncated')
  const master = await derive(passphrase, keyfile, salt, health.memoryKiB || SAFE_MEMORY_KIB, health.time || SAFE_TIME)
  try {
    const mac = sha256(concatBytes(blob.subarray(0, indexEnd), master))
    const stored = blob.subarray(indexEnd, indexEnd + 32)
    if (hex(mac) !== hex(stored)) throw new Error('Wrong key')
    let packed: PackedItem[]
    try {
      packed = JSON.parse(fromUtf8(open(master, indexNonce, blob.subarray(indexStart, indexEnd), utf8('index')))) as PackedItem[]
    } catch {
      throw new Error('Tampered')
    }
    const items: SafeItem[] = []
    let damaged = 0
    for (const row of packed) {
      try {
        const wrap = unhex(row.nonce)
        const itemKey = open(master, wrap.subarray(0, 24), wrap.subarray(48), utf8(`wrap:${row.id}`))
        try {
          const payload = JSON.parse(fromUtf8(open(itemKey, wrap.subarray(24, 48), unhex(row.cipher), utf8(row.id)))) as { secret: SafeSecret | null; data: string }
          items.push({
            id: row.id,
            kind: row.kind,
            name: row.name,
            folder: row.folder,
            tags: row.tags,
            mime: row.mime,
            updatedAt: row.updatedAt,
            bytes: unhex(payload.data),
            secret: payload.secret ?? undefined
          })
        } finally {
          zeroize(itemKey)
        }
      } catch {
        damaged += 1
      }
    }
    return { items, health: { ...health, items: items.length, status: damaged ? 'Tampered' : 'Healthy' } }
  } finally {
    zeroize(master)
  }
}

const DB = 'leprechaun-safe'
const STORE = 'vault'

export async function saveDeviceVault(blob: Uint8Array): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(blob, 'current')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

export async function loadDeviceVault(): Promise<Uint8Array | null> {
  const db = await openDb()
  const blob = await new Promise<Uint8Array | null>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get('current')
    req.onsuccess = () => resolve(req.result ? new Uint8Array(req.result as ArrayBuffer) : null)
    req.onerror = () => reject(req.error)
  })
  db.close()
  return blob
}

export async function wipeDeviceVault(): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete('current')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
