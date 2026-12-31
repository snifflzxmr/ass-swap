import { xchacha20poly1305 } from '@noble/ciphers/chacha'
import { sha256 } from '@noble/hashes/sha2'
import { bytesToHex, concatBytes, fromUtf8, hexToBytes, randomBytes, utf8, zeroize } from '@/lib/tools/bytes'

export const DROP_CHUNK = 16 * 1024

export function newDropSecret(): Uint8Array {
  return randomBytes(32)
}

export function encodeDropFragment(sessionId: string, secret: Uint8Array, seedSecret?: Uint8Array): string {
  const base = `v1.${sessionId}.${bytesToHex(secret)}`
  return seedSecret ? `${base}.${bytesToHex(seedSecret)}` : base
}

export function decodeDropFragment(hash: string): { sessionId: string; secret: Uint8Array; seedSecret?: Uint8Array } | null {
  const value = hash.startsWith('#') ? hash.slice(1) : hash
  const parts = value.split('.')
  if ((parts.length !== 3 && parts.length !== 4) || parts[0] !== 'v1') return null
  const sessionId = parts[1] ?? ''
  const secret = hexToBytes(parts[2] ?? '')
  if (!/^[0-9a-f]{16}$/.test(sessionId) || !secret || (secret.length !== 32 && secret[0] !== 1)) return null
  if (parts.length === 3) return { sessionId, secret }
  const seedSecret = hexToBytes(parts[3] ?? '')
  if (!seedSecret || seedSecret.length !== 32) return null
  return { sessionId, secret, seedSecret }
}

export async function wrapDropSecret(secret: Uint8Array, passphrase: string): Promise<Uint8Array> {
  if (!passphrase) return secret
  const salt = randomBytes(16)
  const { argon2idAsync } = await import('@noble/hashes/argon2')
  const key = await argon2idAsync(passphrase, salt, { t: 3, m: 64 * 1024, p: 1, dkLen: 32 })
  try {
    const nonce = randomBytes(24)
    const cipher = xchacha20poly1305(key, nonce).encrypt(secret)
    return concatBytes(Uint8Array.of(1), salt, nonce, cipher)
  } finally {
    zeroize(key)
  }
}

export async function unwrapDropSecret(wrapped: Uint8Array, passphrase: string): Promise<Uint8Array> {
  if (wrapped.length === 32) return wrapped
  if (wrapped[0] !== 1 || wrapped.length < 1 + 16 + 24 + 16) throw new Error('This drop needs the extra passphrase.')
  const salt = wrapped.subarray(1, 17)
  const nonce = wrapped.subarray(17, 41)
  const cipher = wrapped.subarray(41)
  const { argon2idAsync } = await import('@noble/hashes/argon2')
  const key = await argon2idAsync(passphrase, salt, { t: 3, m: 64 * 1024, p: 1, dkLen: 32 })
  try {
    return xchacha20poly1305(key, nonce).decrypt(cipher)
  } catch {
    throw new Error('Wrong passphrase.')
  } finally {
    zeroize(key)
  }
}

export function encryptDropChunk(secret: Uint8Array, index: number, final: boolean, plain: Uint8Array): Uint8Array {
  const nonce = randomBytes(24)
  const aad = concatBytes(utf8('LEPDROP1'), Uint8Array.of(final ? 1 : 0), Uint8Array.of((index >>> 24) & 0xff, (index >>> 16) & 0xff, (index >>> 8) & 0xff, index & 0xff))
  const cipher = xchacha20poly1305(secret, nonce, aad).encrypt(plain)
  return concatBytes(nonce, cipher)
}

export function decryptDropChunk(secret: Uint8Array, index: number, final: boolean, packet: Uint8Array): Uint8Array {
  if (packet.length < 24 + 16) throw new Error('Truncated chunk.')
  const nonce = packet.subarray(0, 24)
  const cipher = packet.subarray(24)
  const aad = concatBytes(utf8('LEPDROP1'), Uint8Array.of(final ? 1 : 0), Uint8Array.of((index >>> 24) & 0xff, (index >>> 16) & 0xff, (index >>> 8) & 0xff, index & 0xff))
  return xchacha20poly1305(secret, nonce, aad).decrypt(cipher)
}

export function hashBytes(bytes: Uint8Array): string {
  return bytesToHex(sha256(bytes))
}

export function encryptSignal(secret: Uint8Array, payload: unknown): string {
  const nonce = randomBytes(24)
  const cipher = xchacha20poly1305(secret, nonce).encrypt(utf8(JSON.stringify(payload)))
  return bytesToHex(concatBytes(nonce, cipher))
}

export function decryptSignal(secret: Uint8Array, hex: string): unknown {
  const raw = hexToBytes(hex)
  if (!raw || raw.length < 24 + 16) throw new Error('Bad signaling payload.')
  const plain = xchacha20poly1305(secret, raw.subarray(0, 24)).decrypt(raw.subarray(24))
  return JSON.parse(fromUtf8(plain))
}
