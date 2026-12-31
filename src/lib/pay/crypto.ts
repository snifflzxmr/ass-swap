import { ed25519 } from '@noble/curves/ed25519'
import { keccak256 } from 'ethers'

// Monero check_tx_key math: Keccak, reduced scalars, and 8 * (r * A).
// The same module runs in the browser and in Node tests.

const L = (1n << 252n) + 27742317777372353535851937790883648493n

export type Point = InstanceType<typeof ed25519.Point>

export function bytesToHex(bytes: Uint8Array): string {
  let out = ''
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0')
  return out
}

export function hexToBytes(hex: string): Uint8Array | null {
  const value = hex.trim().toLowerCase()
  if (value.length === 0 || value.length % 2 !== 0 || /[^0-9a-f]/.test(value)) return null
  const out = new Uint8Array(value.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16)
  return out
}

export function keccak(bytes: Uint8Array): Uint8Array {
  const hex = keccak256(bytes).slice(2)
  const out = hexToBytes(hex)
  if (!out) throw new Error('keccak')
  return out
}

function bytesToBigIntLE(bytes: Uint8Array): bigint {
  let value = 0n
  for (let i = bytes.length - 1; i >= 0; i--) value = (value << 8n) + BigInt(bytes[i] ?? 0)
  return value
}

export function pointFromBytes(bytes: Uint8Array): Point | null {
  if (bytes.length !== 32) return null
  try {
    return ed25519.Point.fromBytes(bytes, false)
  } catch {
    try {
      return ed25519.Point.fromHex(bytesToHex(bytes))
    } catch {
      return null
    }
  }
}

export function pointToBytes(point: Point): Uint8Array {
  return point.toRawBytes()
}

export function scalarFromBytes(bytes: Uint8Array): bigint | null {
  if (bytes.length !== 32) return null
  const value = bytesToBigIntLE(bytes)
  if (value >= L) return null
  return value
}

export function reduceScalar(bytes: Uint8Array): bigint {
  return bytesToBigIntLE(bytes) % L
}

export function hashToScalar(bytes: Uint8Array): bigint {
  return reduceScalar(keccak(bytes))
}

function mul8(point: Point): Point {
  return point.multiplyUnsafe(8n)
}

export function generateKeyDerivation(viewPub: Uint8Array, txSecret: Uint8Array): Uint8Array | null {
  const point = pointFromBytes(viewPub)
  const scalar = scalarFromBytes(txSecret)
  if (!point || scalar === null || scalar === 0n) return null
  return pointToBytes(mul8(point.multiplyUnsafe(scalar)))
}

export function scalarToBytes(value: bigint): Uint8Array {
  let n = ((value % L) + L) % L
  const out = new Uint8Array(32)
  for (let i = 0; i < 32; i++) {
    out[i] = Number(n & 0xffn)
    n >>= 8n
  }
  return out
}

export function randomScalarBytes(): Uint8Array {
  for (;;) {
    const bytes = new Uint8Array(32)
    crypto.getRandomValues(bytes)
    const reduced = reduceScalar(bytes)
    if (reduced !== 0n) return scalarToBytes(reduced)
  }
}

export function scalarmultBase(scalar: Uint8Array): Uint8Array | null {
  const value = scalarFromBytes(scalar)
  if (value === null || value === 0n) return null
  return pointToBytes(ed25519.Point.BASE.multiplyUnsafe(value))
}

export function scalarmult(pointBytes: Uint8Array, scalar: Uint8Array): Uint8Array | null {
  const point = pointFromBytes(pointBytes)
  const value = scalarFromBytes(scalar)
  if (!point || value === null) return null
  if (value === 0n) return pointToBytes(ed25519.Point.ZERO)
  return pointToBytes(point.multiplyUnsafe(value))
}

export function addPoints(left: Uint8Array, right: Uint8Array): Uint8Array | null {
  const a = pointFromBytes(left)
  const b = pointFromBytes(right)
  if (!a || !b) return null
  return pointToBytes(a.add(b))
}

export function scMulSub(k: Uint8Array, c: Uint8Array, r: Uint8Array): Uint8Array | null {
  const kk = scalarFromBytes(k)
  const cc = scalarFromBytes(c)
  const rr = scalarFromBytes(r)
  if (kk === null || cc === null || rr === null) return null
  return scalarToBytes(kk - cc * rr)
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

export const ZERO_POINT = new Uint8Array(32)

const INV_EIGHT = (() => {
  // Modular inverse of 8 modulo L, used to clear torsion: 8 * ((1/8) * P).
  let a = 8n
  let b = L
  let x0 = 1n
  let x1 = 0n
  while (b !== 0n) {
    const q = a / b
    ;[a, b] = [b, a % b]
    ;[x0, x1] = [x1, x0 - q * x1]
  }
  return ((x0 % L) + L) % L
})()

export function clearTorsion(pointBytes: Uint8Array): Uint8Array | null {
  const point = pointFromBytes(pointBytes)
  if (!point) return null
  return pointToBytes(mul8(point.multiplyUnsafe(INV_EIGHT)))
}

export function derivationFromSharedSecret(shared: Uint8Array): Uint8Array | null {
  const point = pointFromBytes(shared)
  if (!point) return null
  return pointToBytes(mul8(point))
}

export function derivationToScalar(derivation: Uint8Array, outputIndex: number): bigint {
  const index = encodeVarint(outputIndex)
  const buf = new Uint8Array(derivation.length + index.length)
  buf.set(derivation)
  buf.set(index, derivation.length)
  return hashToScalar(buf)
}

export function derivePublicKey(derivation: Uint8Array, outputIndex: number, spendPub: Uint8Array): Uint8Array | null {
  const base = pointFromBytes(spendPub)
  if (!base) return null
  const scalar = derivationToScalar(derivation, outputIndex)
  if (scalar === 0n) return pointToBytes(base)
  return pointToBytes(ed25519.Point.BASE.multiplyUnsafe(scalar).add(base))
}

export function deriveViewTag(derivation: Uint8Array, outputIndex: number): number {
  const salt = new TextEncoder().encode('view_tag')
  const index = encodeVarint(outputIndex)
  const buf = new Uint8Array(salt.length + derivation.length + index.length)
  buf.set(salt)
  buf.set(derivation, salt.length)
  buf.set(index, salt.length + derivation.length)
  return keccak(buf)[0] ?? 0
}

export function encodeVarint(value: number): Uint8Array {
  const out: number[] = []
  let n = value
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80)
    n >>>= 7
  }
  out.push(n)
  return Uint8Array.from(out)
}

export function commitmentPoint(mask: bigint, amount: bigint): Uint8Array | null {
  const H = pointFromBytes(hexToBytes('8b655970153799af2aeadc9ff1add0ea6c7251d54154cfa92c173a0dd39c1f94')!)
  if (!H) return null
  const left = mask === 0n ? ed25519.Point.ZERO : ed25519.Point.BASE.multiplyUnsafe(mask)
  const right = amount === 0n ? ed25519.Point.ZERO : H.multiplyUnsafe(amount)
  return pointToBytes(left.add(right))
}

export function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0)
  return diff === 0
}

export { L }
