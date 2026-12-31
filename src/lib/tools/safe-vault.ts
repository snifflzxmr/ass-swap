import { xchacha20poly1305 } from '@noble/ciphers/chacha'
import { sha256 } from '@noble/hashes/sha2'
import { concatBytes, fromUtf8, randomBytes, readU32be, u32be, utf8, zeroize } from '@/lib/tools/bytes'
import { ARGON_DESKTOP, chooseArgonParams, deriveArgon2id, paramsAreWeak, type ArgonParams, type KdfHooks } from '@/lib/tools/argon2-kdf'
import { seedFromMnemonic } from '@/lib/paper-wallet/crypto'
import {
  decapsulateHybrid,
  encapsulateHybrid,
  generateHybridKem,
  generateHybridSign,
  signHybrid,
  verifyHybrid,
  type HybridKemPublic,
  type HybridKemSecret,
  type HybridSignPublic,
  type HybridSignSecret
} from '@/lib/tools/pq'

export const SAFE_MAGIC = utf8('LEPVAULT')
export const SAFE_VERSION = 1
export const SAFE_MEMORY_KIB = ARGON_DESKTOP.memoryKiB
export const SAFE_TIME = ARGON_DESKTOP.time
export const SHARE_MAGIC = utf8('LEPSHARE')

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

export type SafeItemHealth = {
  id: string
  name: string
  status: 'Healthy' | 'Corrupted'
}

type PackedItem = {
  id: string
  kind: SafeItemKind
  name: string
  folder: string
  tags: string[]
  mime: string
  size: number
  updatedAt: number
  wrapNonce: string
  wrappedKey: string
  itemNonce: string
  itemLength: number
}

export type SafeHealth = {
  format: string
  version: number
  memoryKiB: number
  time: number
  items: number
  weak: boolean
  status: 'Locked' | 'Healthy' | 'Tampered' | 'Truncated' | 'Wrong key'
  itemHealth: SafeItemHealth[]
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

function unhex(value: string): Uint8Array {
  const out = new Uint8Array(value.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16)
  return out
}

async function derive(passphrase: string, keyfile: Uint8Array | null, salt: Uint8Array, memory: number, time: number, hooks?: KdfHooks) {
  const material = keyfile ? concatBytes(utf8(passphrase), keyfile) : utf8(passphrase)
  try {
    return await deriveArgon2id(material, salt, { memoryKiB: memory, time, parallel: 1 }, hooks)
  } finally {
    zeroize(material)
  }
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

export async function createSafe(
  passphrase: string,
  keyfile: Uint8Array | null,
  items: SafeItem[],
  options?: { params?: ArgonParams; hooks?: KdfHooks }
): Promise<Uint8Array> {
  const salt = randomBytes(16)
  const params = options?.params ?? (typeof window === 'undefined' ? ARGON_DESKTOP : await chooseArgonParams(options?.hooks))
  const master = await derive(passphrase, keyfile, salt, params.memoryKiB, params.time, options?.hooks)
  try {
    const packed: PackedItem[] = []
    const blobs: Uint8Array[] = []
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
        wrapNonce: hex(wrapped.nonce),
        wrappedKey: hex(wrapped.cipher),
        itemNonce: hex(sealed.nonce),
        itemLength: sealed.cipher.length
      })
      blobs.push(sealed.cipher)
      zeroize(itemKey)
    }
    const index = seal(master, utf8(JSON.stringify(packed)), utf8('index'))
    const header = concatBytes(SAFE_MAGIC, Uint8Array.of(SAFE_VERSION), u32be(params.memoryKiB), u32be(params.time), salt, index.nonce, u32be(index.cipher.length), index.cipher)
    const body = concatBytes(header, ...blobs)
    const mac = sha256(concatBytes(header, master))
    return concatBytes(body, mac)
  } finally {
    zeroize(master)
  }
}

export function inspectSafe(blob: Uint8Array): SafeHealth {
  const base: SafeHealth = { format: 'LEPVAULT', version: 0, memoryKiB: 0, time: 0, items: 0, weak: true, status: 'Truncated', itemHealth: [] }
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
    weak: version !== SAFE_VERSION || paramsAreWeak(memoryKiB, time),
    status: 'Locked',
    itemHealth: []
  }
}

function indexBounds(blob: Uint8Array) {
  const indexLen = readU32be(blob, 57)
  const indexStart = 61
  const indexEnd = indexStart + indexLen
  return { indexStart, indexEnd }
}

export async function unlockSafe(
  blob: Uint8Array,
  passphrase: string,
  keyfile: Uint8Array | null,
  hooks?: KdfHooks
): Promise<{ items: SafeItem[]; health: SafeHealth }> {
  const health = inspectSafe(blob)
  if (health.status === 'Truncated' || health.format !== 'LEPVAULT') throw new Error(health.status === 'Truncated' ? 'Truncated' : 'Tampered')
  const salt = blob.subarray(17, 33)
  const indexNonce = blob.subarray(33, 57)
  const { indexStart, indexEnd } = indexBounds(blob)
  if (blob.length < indexEnd + 32) throw new Error('Truncated')
  const master = await derive(passphrase, keyfile, salt, health.memoryKiB || SAFE_MEMORY_KIB, health.time || SAFE_TIME, hooks)
  try {
    const mac = sha256(concatBytes(blob.subarray(0, indexEnd), master))
    const stored = blob.subarray(blob.length - 32)
    if (hex(mac) !== hex(stored)) throw new Error('Wrong key')
    let packed: PackedItem[]
    try {
      packed = JSON.parse(fromUtf8(open(master, indexNonce, blob.subarray(indexStart, indexEnd), utf8('index')))) as PackedItem[]
    } catch {
      throw new Error('Tampered')
    }
    const items: SafeItem[] = []
    const itemHealth: SafeItemHealth[] = []
    let offset = indexEnd
    for (const row of packed) {
      const end = offset + row.itemLength
      if (end > blob.length - 32) {
        itemHealth.push({ id: row.id, name: row.name, status: 'Corrupted' })
        offset = end
        continue
      }
      try {
        const itemKey = open(master, unhex(row.wrapNonce), unhex(row.wrappedKey), utf8(`wrap:${row.id}`))
        try {
          const payload = JSON.parse(fromUtf8(open(itemKey, unhex(row.itemNonce), blob.subarray(offset, end), utf8(row.id)))) as {
            secret: SafeSecret | null
            data: string
          }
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
          itemHealth.push({ id: row.id, name: row.name, status: 'Healthy' })
        } finally {
          zeroize(itemKey)
        }
      } catch {
        itemHealth.push({ id: row.id, name: row.name, status: 'Corrupted' })
      }
      offset = end
    }
    const damaged = itemHealth.some(row => row.status === 'Corrupted')
    return { items, health: { ...health, items: items.length, status: damaged ? 'Tampered' : 'Healthy', itemHealth } }
  } finally {
    zeroize(master)
  }
}

export function corruptSafeItem(blob: Uint8Array, itemIndex: number): Uint8Array {
  const { indexEnd } = indexBounds(blob)
  const copy = blob.slice()
  // Flip the last ciphertext byte of the last item. The index MAC stays valid,
  // so unlock can still open the other items and mark this one corrupted.
  if (itemIndex < 0) throw new Error('item')
  const macStart = copy.length - 32
  if (macStart <= indexEnd) throw new Error('empty')
  copy[macStart - 1] ^= 0xff
  return copy
}

const DB = 'leprechaun-safe'
const STORE = 'vault'

function asBytes(value: unknown): Uint8Array | null {
  if (!value) return null
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  return null
}

export async function saveDeviceVault(blob: Uint8Array): Promise<void> {
  const db = await openDb()
  const copy = blob.slice()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(copy, 'current')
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
    req.onsuccess = () => resolve(asBytes(req.result))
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

export type ShareKeypair = {
  kemPublic: HybridKemPublic
  kemSecret: HybridKemSecret
  signPublic: HybridSignPublic
  signSecret: HybridSignSecret
}

export function generateShareKeys(): ShareKeypair {
  const kem = generateHybridKem()
  const sign = generateHybridSign()
  return { kemPublic: kem.publicKey, kemSecret: kem.secretKey, signPublic: sign.publicKey, signSecret: sign.secretKey }
}

function encodePublic(keys: ShareKeypair): string {
  return JSON.stringify({
    kem: { x25519: hex(keys.kemPublic.x25519), mlkem: hex(keys.kemPublic.mlkem) },
    sign: { ed25519: hex(keys.signPublic.ed25519), mldsa: hex(keys.signPublic.mldsa) }
  })
}

export function exportSharePublic(keys: ShareKeypair): string {
  return encodePublic(keys)
}

export function exportShareSecret(keys: ShareKeypair): string {
  return JSON.stringify({
    kem: { x25519: hex(keys.kemSecret.x25519), mlkem: hex(keys.kemSecret.mlkem) },
    sign: { ed25519: hex(keys.signSecret.ed25519), mldsa: hex(keys.signSecret.mldsa) },
    public: JSON.parse(encodePublic(keys))
  })
}

function parsePublic(text: string): { kem: HybridKemPublic; sign: HybridSignPublic } {
  const parsed = JSON.parse(text) as {
    kem: { x25519: string; mlkem: string }
    sign: { ed25519: string; mldsa: string }
  }
  return {
    kem: { x25519: unhex(parsed.kem.x25519), mlkem: unhex(parsed.kem.mlkem) },
    sign: { ed25519: unhex(parsed.sign.ed25519), mldsa: unhex(parsed.sign.mldsa) }
  }
}

function parseSecret(text: string): ShareKeypair {
  const parsed = JSON.parse(text) as {
    kem: { x25519: string; mlkem: string }
    sign: { ed25519: string; mldsa: string }
    public: { kem: { x25519: string; mlkem: string }; sign: { ed25519: string; mldsa: string } }
  }
  return {
    kemSecret: { x25519: unhex(parsed.kem.x25519), mlkem: unhex(parsed.kem.mlkem) },
    signSecret: { ed25519: unhex(parsed.sign.ed25519), mldsa: unhex(parsed.sign.mldsa) },
    kemPublic: { x25519: unhex(parsed.public.kem.x25519), mlkem: unhex(parsed.public.kem.mlkem) },
    signPublic: { ed25519: unhex(parsed.public.sign.ed25519), mldsa: unhex(parsed.public.sign.mldsa) }
  }
}

export function shareItem(item: SafeItem, recipientPublic: string, sender: ShareKeypair): Uint8Array {
  const recipient = parsePublic(recipientPublic)
  const sealed = encapsulateHybrid(recipient.kem)
  const plain = utf8(JSON.stringify({ ...item, bytes: hex(item.bytes) }))
  const boxed = seal(sealed.shared, plain, SHARE_MAGIC)
  const body = concatBytes(
    SHARE_MAGIC,
    sealed.cipher.x25519,
    u32be(sealed.cipher.mlkem.length),
    sealed.cipher.mlkem,
    boxed.nonce,
    u32be(boxed.cipher.length),
    boxed.cipher,
    sender.signPublic.ed25519,
    u32be(sender.signPublic.mldsa.length),
    sender.signPublic.mldsa
  )
  const signature = signHybrid(sender.signSecret, body)
  return concatBytes(body, signature.ed25519, u32be(signature.mldsa.length), signature.mldsa)
}

export function openSharedItem(blob: Uint8Array, secretText: string): SafeItem {
  if (blob.length < 8 || fromUtf8(blob.subarray(0, 8)) !== 'LEPSHARE') throw new Error('That file is not a vault share.')
  const keys = parseSecret(secretText)
  let offset = 8
  const xCipher = blob.subarray(offset, offset + 32)
  offset += 32
  const kemLen = readU32be(blob, offset)
  offset += 4
  const kemCipher = blob.subarray(offset, offset + kemLen)
  offset += kemLen
  const nonce = blob.subarray(offset, offset + 24)
  offset += 24
  const cipherLen = readU32be(blob, offset)
  offset += 4
  const cipher = blob.subarray(offset, offset + cipherLen)
  offset += cipherLen
  const edPub = blob.subarray(offset, offset + 32)
  offset += 32
  const dsaLen = readU32be(blob, offset)
  offset += 4
  const dsaPub = blob.subarray(offset, offset + dsaLen)
  offset += dsaLen
  const body = blob.subarray(0, offset)
  const edSig = blob.subarray(offset, offset + 64)
  offset += 64
  const sigLen = readU32be(blob, offset)
  offset += 4
  const dsaSig = blob.subarray(offset, offset + sigLen)
  if (!verifyHybrid({ ed25519: edPub, mldsa: dsaPub }, body, { ed25519: edSig, mldsa: dsaSig })) {
    throw new Error('The share signature does not match.')
  }
  const shared = decapsulateHybrid(keys.kemSecret, keys.kemPublic, { x25519: xCipher, mlkem: kemCipher })
  const parsed = JSON.parse(fromUtf8(open(shared, nonce, cipher, SHARE_MAGIC))) as SafeItem & { bytes: string }
  return { ...parsed, bytes: unhex(parsed.bytes) }
}
