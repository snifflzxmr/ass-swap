import { xchacha20poly1305 } from '@noble/ciphers/chacha'
import { sha256 } from '@noble/hashes/sha2'
import { bytesToHex, concatBytes, fromUtf8, hexToBytes, randomBytes, readU32be, u32be, utf8, zeroize } from '@/lib/tools/bytes'
import { ARGON_DESKTOP, chooseArgonParams, deriveArgon2id, type KdfHooks } from '@/lib/tools/argon2-kdf'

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

export async function wrapDropSecret(secret: Uint8Array, passphrase: string, hooks?: KdfHooks): Promise<Uint8Array> {
  if (!passphrase) return secret
  const salt = randomBytes(16)
  const params = typeof window === 'undefined' ? ARGON_DESKTOP : await chooseArgonParams(hooks)
  const key = await deriveArgon2id(utf8(passphrase), salt, params, hooks)
  try {
    const nonce = randomBytes(24)
    const cipher = xchacha20poly1305(key, nonce).encrypt(secret)
    return concatBytes(Uint8Array.of(2), u32be(params.memoryKiB), u32be(params.time), salt, nonce, cipher)
  } finally {
    zeroize(key)
  }
}

export async function unwrapDropSecret(wrapped: Uint8Array, passphrase: string, hooks?: KdfHooks): Promise<Uint8Array> {
  if (wrapped.length === 32) return wrapped
  const version = wrapped[0]
  if (version !== 1 && version !== 2) throw new Error('This drop needs the extra passphrase.')
  const header = version === 2 ? 1 + 8 : 1
  if (wrapped.length < header + 16 + 24 + 16) throw new Error('This drop needs the extra passphrase.')
  const memoryKiB = version === 2 ? readU32be(wrapped, 1) : ARGON_DESKTOP.memoryKiB
  const time = version === 2 ? readU32be(wrapped, 5) : ARGON_DESKTOP.time
  const salt = wrapped.subarray(header, header + 16)
  const nonce = wrapped.subarray(header + 16, header + 40)
  const cipher = wrapped.subarray(header + 40)
  const key = await deriveArgon2id(utf8(passphrase), salt, { memoryKiB, time, parallel: 1 }, hooks)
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
