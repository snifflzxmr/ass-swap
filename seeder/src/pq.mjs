import { x25519 } from '@noble/curves/ed25519'
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js'
import { hkdf } from '@noble/hashes/hkdf'
import { sha256 } from '@noble/hashes/sha2'
import { randomBytes } from 'node:crypto'

function concat(...parts) {
  return Buffer.concat(parts.map(part => Buffer.from(part)))
}

function combine(parts, transcript) {
  return hkdf(sha256, concat(...parts), sha256(transcript), new TextEncoder().encode('lep-hybrid-kem-v1'), 32)
}

export function generateHybridKem() {
  const xSecret = new Uint8Array(randomBytes(32))
  const kem = ml_kem768.keygen()
  return {
    publicKey: { x25519: x25519.getPublicKey(xSecret), mlkem: kem.publicKey },
    secretKey: { x25519: xSecret, mlkem: kem.secretKey }
  }
}

export function encapsulateHybrid(publicKey) {
  const eph = new Uint8Array(randomBytes(32))
  const xPub = x25519.getPublicKey(eph)
  const xShared = x25519.getSharedSecret(eph, publicKey.x25519)
  const kem = ml_kem768.encapsulate(publicKey.mlkem)
  return {
    cipher: { x25519: xPub, mlkem: kem.cipherText },
    shared: combine([xShared, kem.sharedSecret], concat(publicKey.x25519, publicKey.mlkem, xPub, kem.cipherText))
  }
}

export function decapsulateHybrid(secretKey, publicKey, cipher) {
  const xShared = x25519.getSharedSecret(secretKey.x25519, cipher.x25519)
  const kemShared = ml_kem768.decapsulate(cipher.mlkem, secretKey.mlkem)
  return combine([xShared, kemShared], concat(publicKey.x25519, publicKey.mlkem, cipher.x25519, cipher.mlkem))
}

export function pubToJson(publicKey) {
  return { x25519: Buffer.from(publicKey.x25519).toString('hex'), mlkem: Buffer.from(publicKey.mlkem).toString('hex') }
}

export function pubFromJson(value) {
  return { x25519: Uint8Array.from(Buffer.from(value.x25519, 'hex')), mlkem: Uint8Array.from(Buffer.from(value.mlkem, 'hex')) }
}

export function cipherToJson(cipher) {
  return { x25519: Buffer.from(cipher.x25519).toString('hex'), mlkem: Buffer.from(cipher.mlkem).toString('hex') }
}

export function cipherFromJson(value) {
  return { x25519: Uint8Array.from(Buffer.from(value.x25519, 'hex')), mlkem: Uint8Array.from(Buffer.from(value.mlkem, 'hex')) }
}
