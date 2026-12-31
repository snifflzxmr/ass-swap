import { x25519, ed25519 } from '@noble/curves/ed25519'
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js'
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js'
import { hkdf } from '@noble/hashes/hkdf'
import { sha256 } from '@noble/hashes/sha2'
import { concatBytes, randomBytes, utf8 } from '@/lib/tools/bytes'

export type HybridKemPublic = {
  x25519: Uint8Array
  mlkem: Uint8Array
}

export type HybridKemSecret = {
  x25519: Uint8Array
  mlkem: Uint8Array
}

export type HybridKemCipher = {
  x25519: Uint8Array
  mlkem: Uint8Array
}

export type HybridSignPublic = {
  ed25519: Uint8Array
  mldsa: Uint8Array
}

export type HybridSignSecret = {
  ed25519: Uint8Array
  mldsa: Uint8Array
}

export type HybridSignature = {
  ed25519: Uint8Array
  mldsa: Uint8Array
}

function combine(parts: Uint8Array[], transcript: Uint8Array): Uint8Array {
  return hkdf(sha256, concatBytes(...parts), sha256(transcript), utf8('lep-hybrid-kem-v1'), 32)
}

export function generateHybridKem(): { publicKey: HybridKemPublic; secretKey: HybridKemSecret } {
  const xSecret = randomBytes(32)
  const kem = ml_kem768.keygen()
  return {
    publicKey: { x25519: x25519.getPublicKey(xSecret), mlkem: kem.publicKey },
    secretKey: { x25519: xSecret, mlkem: kem.secretKey }
  }
}

export function encapsulateHybrid(publicKey: HybridKemPublic): { cipher: HybridKemCipher; shared: Uint8Array } {
  const eph = randomBytes(32)
  const xPub = x25519.getPublicKey(eph)
  const xShared = x25519.getSharedSecret(eph, publicKey.x25519)
  const kem = ml_kem768.encapsulate(publicKey.mlkem)
  const shared = combine([xShared, kem.sharedSecret], concatBytes(publicKey.x25519, publicKey.mlkem, xPub, kem.cipherText))
  return { cipher: { x25519: xPub, mlkem: kem.cipherText }, shared }
}

export function decapsulateHybrid(secretKey: HybridKemSecret, publicKey: HybridKemPublic, cipher: HybridKemCipher): Uint8Array {
  const xShared = x25519.getSharedSecret(secretKey.x25519, cipher.x25519)
  const kemShared = ml_kem768.decapsulate(cipher.mlkem, secretKey.mlkem)
  return combine([xShared, kemShared], concatBytes(publicKey.x25519, publicKey.mlkem, cipher.x25519, cipher.mlkem))
}

export function generateHybridSign(): { publicKey: HybridSignPublic; secretKey: HybridSignSecret } {
  const edSecret = randomBytes(32)
  const dsa = ml_dsa65.keygen()
  return {
    publicKey: { ed25519: ed25519.getPublicKey(edSecret), mldsa: dsa.publicKey },
    secretKey: { ed25519: edSecret, mldsa: dsa.secretKey }
  }
}

export function signHybrid(secretKey: HybridSignSecret, message: Uint8Array): HybridSignature {
  return {
    ed25519: ed25519.sign(message, secretKey.ed25519),
    mldsa: ml_dsa65.sign(message, secretKey.mldsa)
  }
}

export function verifyHybrid(publicKey: HybridSignPublic, message: Uint8Array, signature: HybridSignature): boolean {
  return ed25519.verify(signature.ed25519, message, publicKey.ed25519) && ml_dsa65.verify(signature.mldsa, message, publicKey.mldsa)
}
