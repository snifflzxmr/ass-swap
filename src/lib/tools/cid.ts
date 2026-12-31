import { sha256 } from '@noble/hashes/sha2'

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

function base32(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31]
  return out
}

/** CIDv1, raw codec, sha2-256. The restore link carries this CID, never a key. */
export function rawCid(bytes: Uint8Array): string {
  const digest = sha256(bytes)
  const cid = new Uint8Array(4 + digest.length)
  cid[0] = 0x01
  cid[1] = 0x55
  cid[2] = 0x12
  cid[3] = 0x20
  cid.set(digest, 4)
  return `b${base32(cid)}`
}

export function isRawCid(value: string): boolean {
  return /^b[a-z2-7]{50,80}$/.test(value)
}
