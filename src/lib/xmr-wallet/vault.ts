// Outer encryption for wallet files stored in this browser.
//
// wallet2 already encrypts its keys file with the wallet password (CryptoNight
// key derivation, ChaCha). Ass Wallet wraps that file again with a key from
// Argon2id, so a copy of the browser's IndexedDB still has to get past a
// memory-hard KDF before the wallet2 encryption is even reached.

export type VaultEnvelope = {
  v: 1
  kdf: 'argon2id'
  salt: Uint8Array
  nonce: Uint8Array
  cipher: Uint8Array
  ops: number
  memKiB: number
}

export const VAULT_OPS = 3
export const VAULT_MEM_KIB = 64 * 1024

const MAGIC = new TextEncoder().encode('ASSWALLET1')

type Sodium = {
  ready: Promise<void>
  crypto_pwhash_SALTBYTES: number
  crypto_pwhash_ALG_ARGON2ID13: number
  crypto_aead_xchacha20poly1305_ietf_NPUBBYTES: number
  randombytes_buf(length: number): Uint8Array
  crypto_pwhash(length: number, password: string, salt: Uint8Array, ops: number, mem: number, alg: number): Uint8Array
  crypto_aead_xchacha20poly1305_ietf_encrypt(message: Uint8Array, ad: Uint8Array, secret: null, nonce: Uint8Array, key: Uint8Array): Uint8Array
  crypto_aead_xchacha20poly1305_ietf_decrypt(secret: null, cipher: Uint8Array, ad: Uint8Array, nonce: Uint8Array, key: Uint8Array): Uint8Array
}

let sodiumPromise: Promise<Sodium> | null = null

async function sodium(): Promise<Sodium> {
  if (!sodiumPromise) {
    sodiumPromise = import('libsodium-wrappers-sumo').then(async mod => {
      const lib = ((mod as unknown as { default?: Sodium }).default ?? (mod as unknown as Sodium)) as Sodium
      await lib.ready
      return lib
    })
  }
  return sodiumPromise
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function u32(value: number): Uint8Array {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setUint32(0, value)
  return out
}

function readU32(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset)
}

async function deriveKey(password: string, salt: Uint8Array, ops: number, memKiB: number): Promise<Uint8Array> {
  const lib = await sodium()
  return lib.crypto_pwhash(32, password, salt, ops, memKiB * 1024, lib.crypto_pwhash_ALG_ARGON2ID13)
}

export function packWalletData(keys: Uint8Array, cache: Uint8Array): Uint8Array {
  return concat([MAGIC, u32(keys.length), keys, u32(cache.length), cache])
}

export function unpackWalletData(bytes: Uint8Array): { keys: Uint8Array; cache: Uint8Array } {
  for (let i = 0; i < MAGIC.length; i++) {
    if (bytes[i] !== MAGIC[i]) throw new Error('Wallet data is damaged')
  }
  let offset = MAGIC.length
  const keysLength = readU32(bytes, offset)
  offset += 4
  const keys = bytes.slice(offset, offset + keysLength)
  offset += keysLength
  const cacheLength = readU32(bytes, offset)
  offset += 4
  const cache = bytes.slice(offset, offset + cacheLength)
  if (keys.length !== keysLength || cache.length !== cacheLength) throw new Error('Wallet data is damaged')
  return { keys, cache }
}

export async function sealVault(password: string, plain: Uint8Array): Promise<VaultEnvelope> {
  const lib = await sodium()
  const salt = lib.randombytes_buf(lib.crypto_pwhash_SALTBYTES)
  const nonce = lib.randombytes_buf(lib.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES)
  const key = await deriveKey(password, salt, VAULT_OPS, VAULT_MEM_KIB)
  try {
    const cipher = lib.crypto_aead_xchacha20poly1305_ietf_encrypt(plain, MAGIC, null, nonce, key)
    return { v: 1, kdf: 'argon2id', salt, nonce, cipher, ops: VAULT_OPS, memKiB: VAULT_MEM_KIB }
  } finally {
    key.fill(0)
  }
}

export async function openVault(password: string, envelope: VaultEnvelope): Promise<Uint8Array> {
  if (!envelope || envelope.v !== 1 || envelope.kdf !== 'argon2id') throw new Error('Unknown wallet storage format')
  const lib = await sodium()
  const key = await deriveKey(password, envelope.salt, envelope.ops, envelope.memKiB)
  try {
    return lib.crypto_aead_xchacha20poly1305_ietf_decrypt(null, envelope.cipher, MAGIC, envelope.nonce, key)
  } catch {
    throw new Error('Wrong password')
  } finally {
    key.fill(0)
  }
}

export function isVaultEnvelope(value: unknown): value is VaultEnvelope {
  if (!value || typeof value !== 'object') return false
  const v = value as Partial<VaultEnvelope>
  return v.v === 1 && v.kdf === 'argon2id' && v.salt instanceof Uint8Array && v.nonce instanceof Uint8Array && v.cipher instanceof Uint8Array
}
