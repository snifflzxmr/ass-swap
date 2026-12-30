import { xchacha20poly1305 } from '@noble/ciphers/chacha'
import { hkdf } from '@noble/hashes/hkdf'
import { hmac } from '@noble/hashes/hmac'
import { sha256 } from '@noble/hashes/sha2'
import { schnorr, hashes } from '@noble/secp256k1'
import { randomBytes } from 'node:crypto'

hashes.sha256 = message => sha256(message)
hashes.hmacSha256 = (key, message) => hmac(sha256, key, message)

export function hex(bytes) {
  return Buffer.from(bytes).toString('hex')
}

export function fromHex(value) {
  if (!/^[0-9a-f]+$/.test(value) || value.length % 2) return null
  return new Uint8Array(Buffer.from(value, 'hex'))
}

export function random(length) {
  return new Uint8Array(randomBytes(length))
}

export function encryptSignal(secret, payload) {
  const nonce = random(24)
  const cipher = xchacha20poly1305(secret, nonce).encrypt(new TextEncoder().encode(JSON.stringify(payload)))
  return hex(Buffer.concat([nonce, cipher]))
}

export function decryptSignal(secret, value) {
  const raw = fromHex(value)
  if (!raw || raw.length < 40) throw new Error('bad signal')
  const plain = xchacha20poly1305(secret, raw.subarray(0, 24)).decrypt(raw.subarray(24))
  return JSON.parse(new TextDecoder().decode(plain))
}

export function presenceKey(secret) {
  const derived = hkdf(sha256, secret, undefined, new TextEncoder().encode('leprechaun-drop-presence'), 32)
  return { secret: derived, pubkey: hex(schnorr.getPublicKey(derived)) }
}

export function signNostrEvent(secret, pubkey, kind, tags, content) {
  const created_at = Math.floor(Date.now() / 1000)
  const payload = JSON.stringify([0, pubkey, created_at, kind, tags, content])
  const id = hex(sha256(new TextEncoder().encode(payload)))
  const sig = hex(schnorr.sign(fromHex(id), secret))
  return { id, pubkey, created_at, kind, tags, content, sig }
}

export function decodeSeedCapability(value) {
  const parts = String(value || '')
    .trim()
    .split('.')
  if (parts.length !== 3 || parts[0] !== 'seed1') return null
  const seedSecret = fromHex(parts[2] || '')
  if (!/^[0-9a-f]{16}$/.test(parts[1] || '') || !seedSecret || seedSecret.length !== 32) return null
  return { sessionId: parts[1], seedSecret }
}

export function encodeInboxCapability(sessionId, inboxSecret) {
  return `inbox1.${sessionId}.${hex(inboxSecret)}`
}
