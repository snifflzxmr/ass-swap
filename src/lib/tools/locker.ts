import { xchacha20poly1305 } from '@noble/ciphers/chacha'
import { sha256 } from '@noble/hashes/sha2'
import { concatBytes, fromUtf8, randomBytes, readU32be, u32be, utf8, zeroize } from '@/lib/tools/bytes'
import { ARGON_DESKTOP, chooseArgonParams, deriveArgon2id, paramsAreWeak, type KdfHooks } from '@/lib/tools/argon2-kdf'

export const LOCKER_MAGIC = utf8('LEPLOCK1')
export const LOCKER_VERSION = 1
export const LOCKER_CHUNK = 64 * 1024
export const ARGON_MEMORY_KIB = ARGON_DESKTOP.memoryKiB
export const ARGON_TIME = ARGON_DESKTOP.time
export const ARGON_PARALLEL = ARGON_DESKTOP.parallel

export type LockerMeta = {
  name: string
  type: string
  size: number
}

function nonceFor(prefix: Uint8Array, index: number): Uint8Array {
  const nonce = new Uint8Array(24)
  nonce.set(prefix)
  nonce.set(u32be(index), 20)
  return nonce
}

async function deriveKey(passphrase: string, salt: Uint8Array, memory = ARGON_MEMORY_KIB, time = ARGON_TIME, parallel = ARGON_PARALLEL, hooks?: KdfHooks) {
  return deriveArgon2id(utf8(passphrase), salt, { memoryKiB: memory, time, parallel }, hooks)
}

function headerBytes(salt: Uint8Array, prefix: Uint8Array, memory: number, time: number, parallel: number, version = LOCKER_VERSION): Uint8Array {
  return concatBytes(LOCKER_MAGIC, Uint8Array.of(version, 1), u32be(memory), u32be(time), u32be(parallel), salt, prefix)
}

export async function encryptLocker(
  passphrase: string,
  meta: LockerMeta,
  plaintext: Uint8Array,
  params?: { memory?: number; time?: number; parallel?: number; version?: number },
  hooks?: KdfHooks
): Promise<Uint8Array> {
  const salt = randomBytes(16)
  const prefix = randomBytes(20)
  const chosen = params?.memory || params?.time ? null : typeof window === 'undefined' ? ARGON_DESKTOP : await chooseArgonParams(hooks)
  const memory = params?.memory ?? chosen?.memoryKiB ?? ARGON_MEMORY_KIB
  const time = params?.time ?? chosen?.time ?? ARGON_TIME
  const parallel = params?.parallel ?? chosen?.parallel ?? ARGON_PARALLEL
  const version = params?.version ?? LOCKER_VERSION
  const header = headerBytes(salt, prefix, memory, time, parallel, version)
  const key = await deriveKey(passphrase, salt, memory, time, parallel, hooks)
  try {
    const metaBytes = utf8(JSON.stringify(meta))
    const parts: Uint8Array[] = [header]
    const total = Math.max(1, Math.ceil((metaBytes.length + 4 + plaintext.length) / LOCKER_CHUNK) || 1)
    const packed = concatBytes(u32be(metaBytes.length), metaBytes, plaintext)
    const hash = sha256(packed)
    const body = concatBytes(packed, hash)
    const chunks = Math.ceil(body.length / LOCKER_CHUNK)
    for (let i = 0; i < chunks; i++) {
      const slice = body.subarray(i * LOCKER_CHUNK, Math.min(body.length, (i + 1) * LOCKER_CHUNK))
      const final = i === chunks - 1 ? 1 : 0
      const aad = concatBytes(header, u32be(i), Uint8Array.of(final))
      const cipher = xchacha20poly1305(key, nonceFor(prefix, i), aad).encrypt(slice)
      parts.push(u32be(i), Uint8Array.of(final), u32be(cipher.length), cipher)
    }
    void total
    return concatBytes(...parts)
  } finally {
    zeroize(key)
  }
}

export async function decryptLocker(passphrase: string, blob: Uint8Array, hooks?: KdfHooks): Promise<{ meta: LockerMeta; bytes: Uint8Array }> {
  if (blob.length < 8 + 2 + 12 + 16 + 20) throw new Error('That file is not a locker archive.')
  if (fromUtf8(blob.subarray(0, 8)) !== 'LEPLOCK1') throw new Error('That file is not a locker archive.')
  if (blob[8] !== LOCKER_VERSION && blob[8] !== 0) throw new Error('This locker version is not supported.')
  const memory = readU32be(blob, 10)
  const time = readU32be(blob, 14)
  const parallel = readU32be(blob, 18)
  const salt = blob.subarray(22, 38)
  const prefix = blob.subarray(38, 58)
  const header = blob.subarray(0, 58)
  const key = await deriveKey(passphrase, salt, memory, time, parallel, hooks)
  try {
    let offset = 58
    let expected = 0
    const pieces: Uint8Array[] = []
    let sawFinal = false
    while (offset < blob.length) {
      if (sawFinal) throw new Error('The archive has trailing data.')
      if (offset + 9 > blob.length) throw new Error('The archive is truncated.')
      const index = readU32be(blob, offset)
      const final = blob[offset + 4]!
      const length = readU32be(blob, offset + 5)
      offset += 9
      if (index !== expected) throw new Error('The archive chunks are out of order.')
      if (offset + length > blob.length) throw new Error('The archive is truncated.')
      const cipher = blob.subarray(offset, offset + length)
      offset += length
      const aad = concatBytes(header, u32be(index), Uint8Array.of(final))
      const plain = xchacha20poly1305(key, nonceFor(prefix, index), aad).decrypt(cipher)
      pieces.push(plain)
      expected += 1
      if (final === 1) sawFinal = true
      else if (final !== 0) throw new Error('The archive chunk flag is invalid.')
    }
    if (!sawFinal) throw new Error('The archive is truncated.')
    const body = concatBytes(...pieces)
    if (body.length < 36) throw new Error('The archive is truncated.')
    const packed = body.subarray(0, body.length - 32)
    const hash = body.subarray(body.length - 32)
    const actual = sha256(packed)
    if (actual.length !== hash.length || actual.some((byte, i) => byte !== hash[i])) throw new Error('The archive hash does not match.')
    const metaLen = readU32be(packed, 0)
    if (4 + metaLen > packed.length) throw new Error('The archive metadata is truncated.')
    const meta = JSON.parse(fromUtf8(packed.subarray(4, 4 + metaLen))) as LockerMeta
    return { meta, bytes: packed.subarray(4 + metaLen) }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('The archive')) throw error
    if (error instanceof Error && error.message.startsWith('That file')) throw error
    if (error instanceof Error && error.message.startsWith('This locker')) throw error
    if (error instanceof Error && (error.message === 'Cancelled.' || error.message.includes('Argon2id') || error.message.includes('key-derivation') || error.message.includes('Vanadium'))) throw error
    throw new Error('Could not decrypt. The passphrase may be wrong, or the file was changed.')
  } finally {
    zeroize(key)
  }
}

export type LockerInspect = {
  format: string
  version: number
  cipher: string
  kdf: string
  memoryKiB: number
  time: number
  parallel: number
  protection: 'passphrase' | 'unknown'
  size: number
  chunks: number
  headerOk: boolean
  weak: boolean
  reencrypt: boolean
  structure: 'ok' | 'truncated' | 'reordered' | 'corrupt'
}

export function inspectLocker(blob: Uint8Array): LockerInspect {
  const size = blob.length
  if (blob.length < 58 || fromUtf8(blob.subarray(0, 8)) !== 'LEPLOCK1') {
    return {
      format: 'unknown',
      version: 0,
      cipher: 'unknown',
      kdf: 'unknown',
      memoryKiB: 0,
      time: 0,
      parallel: 0,
      protection: 'unknown',
      size,
      chunks: 0,
      headerOk: false,
      weak: true,
      reencrypt: true,
      structure: 'corrupt'
    }
  }
  const version = blob[8]!
  const memoryKiB = readU32be(blob, 10)
  const time = readU32be(blob, 14)
  const parallel = readU32be(blob, 18)
  let offset = 58
  let expected = 0
  let sawFinal = false
  let structure: LockerInspect['structure'] = 'ok'
  while (offset < blob.length) {
    if (sawFinal || offset + 9 > blob.length) {
      structure = 'truncated'
      break
    }
    const index = readU32be(blob, offset)
    const final = blob[offset + 4]!
    const length = readU32be(blob, offset + 5)
    offset += 9
    if (index !== expected) structure = 'reordered'
    if (offset + length > blob.length) {
      structure = 'truncated'
      break
    }
    offset += length
    expected += 1
    if (final === 1) sawFinal = true
  }
  if (!sawFinal && structure === 'ok') structure = 'truncated'
  const weak = version < LOCKER_VERSION || paramsAreWeak(memoryKiB, time)
  return {
    format: 'LEPLOCK1',
    version,
    cipher: 'XChaCha20-Poly1305',
    kdf: 'Argon2id',
    memoryKiB,
    time,
    parallel,
    protection: 'passphrase',
    size,
    chunks: expected,
    headerOk: version === LOCKER_VERSION || version === 0,
    weak,
    reencrypt: weak,
    structure
  }
}

export async function checkLockerHealth(
  blob: Uint8Array,
  passphrase?: string
): Promise<LockerInspect & { unlock: 'Locked' | 'Healthy' | 'Corrupted' | 'Truncated' | 'Tampered' | 'Wrong key' }> {
  const inspect = inspectLocker(blob)
  if (!passphrase) return { ...inspect, unlock: 'Locked' }
  try {
    await decryptLocker(passphrase, blob)
    return { ...inspect, unlock: 'Healthy' }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (inspect.structure === 'truncated' || message.includes('truncated')) return { ...inspect, unlock: 'Truncated' }
    if (inspect.structure === 'reordered' || inspect.structure === 'corrupt') return { ...inspect, unlock: 'Corrupted' }
    if (message.includes('hash')) return { ...inspect, unlock: 'Tampered' }
    if (message === 'Cancelled.' || message.includes('Argon2id') || message.includes('key-derivation') || message.includes('Vanadium')) throw error
    return { ...inspect, unlock: 'Wrong key' }
  }
}
