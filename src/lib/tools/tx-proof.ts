import { decodeMoneroBase58, encodeMoneroBase58, moneroAddressKind } from '@/lib/monero-address'
import { payAddressKeys, parseTxExtra, picoToXmr, receivedFromDerivations, type PayPublicTx } from '@/lib/pay/check-tx-key'
import {
  ZERO_POINT,
  addPoints,
  bytesToHex,
  clearTorsion,
  concatBytes,
  derivationFromSharedSecret,
  equalBytes,
  hashToScalar,
  hexToBytes,
  keccak,
  randomScalarBytes,
  scalarmult,
  scalarmultBase,
  scalarFromBytes,
  scalarToBytes,
  scMulSub
} from '@/lib/pay/crypto'

const TXPROOF_V2_SEP = keccak(new TextEncoder().encode('TXPROOF_V2'))
const PK_B58 = encodeMoneroBase58(new Uint8Array(32)).length
const SIG_B58 = encodeMoneroBase58(new Uint8Array(64)).length

export type TxProofKind = 'OutProofV1' | 'OutProofV2' | 'InProofV1' | 'InProofV2'

export type TxProofCheck = {
  kind: TxProofKind
  receivedPico: bigint
  received: string
  confirmations: number
  inPool: boolean
}

function txidBytes(txid: string): Uint8Array | null {
  return hexToBytes(txid.trim().toLowerCase())
}

function prefixHash(txid: string, message: string): Uint8Array | null {
  const id = txidBytes(txid)
  if (!id || id.length !== 32) return null
  return keccak(concatBytes(id, new TextEncoder().encode(message)))
}

function parseKind(sig: string): { kind: TxProofKind; headerLen: number; version: 1 | 2; outbound: boolean } | null {
  if (sig.startsWith('OutProofV2')) return { kind: 'OutProofV2', headerLen: 10, version: 2, outbound: true }
  if (sig.startsWith('OutProofV1')) return { kind: 'OutProofV1', headerLen: 10, version: 1, outbound: true }
  if (sig.startsWith('InProofV2')) return { kind: 'InProofV2', headerLen: 9, version: 2, outbound: false }
  if (sig.startsWith('InProofV1')) return { kind: 'InProofV1', headerLen: 9, version: 1, outbound: false }
  return null
}

function decodeProofBody(sig: string, headerLen: number): { shared: Uint8Array[]; signatures: { c: Uint8Array; r: Uint8Array }[] } | null {
  const body = sig.slice(headerLen).replace(/\s+/g, '')
  const stride = PK_B58 + SIG_B58
  if (body.length === 0 || body.length % stride !== 0) return null
  const shared: Uint8Array[] = []
  const signatures: { c: Uint8Array; r: Uint8Array }[] = []
  for (let i = 0; i < body.length; i += stride) {
    try {
      const pk = decodeMoneroBase58(body.slice(i, i + PK_B58))
      const raw = decodeMoneroBase58(body.slice(i + PK_B58, i + stride))
      if (pk.length !== 32 || raw.length !== 64) return null
      if (scalarFromBytes(raw.subarray(0, 32)) === null || scalarFromBytes(raw.subarray(32, 64)) === null) return null
      shared.push(pk)
      signatures.push({ c: raw.subarray(0, 32), r: raw.subarray(32, 64) })
    } catch {
      return null
    }
  }
  return { shared, signatures }
}

function challenge(
  version: 1 | 2,
  prefix: Uint8Array,
  D: Uint8Array,
  X: Uint8Array,
  Y: Uint8Array,
  R: Uint8Array,
  A: Uint8Array,
  B: Uint8Array
): Uint8Array {
  if (version === 1) return scalarToBytes(hashToScalar(concatBytes(prefix, D, X, Y)))
  return scalarToBytes(hashToScalar(concatBytes(prefix, D, X, Y, TXPROOF_V2_SEP, R, A, B)))
}

export function checkTxProofSig(input: {
  version: 1 | 2
  prefix: Uint8Array
  R: Uint8Array
  A: Uint8Array
  B: Uint8Array | null
  D: Uint8Array
  c: Uint8Array
  r: Uint8Array
}): boolean {
  const cR = scalarmult(input.R, input.c)
  const rBase = input.B ? scalarmult(input.B, input.r) : scalarmultBase(input.r)
  if (!cR || !rBase) return false
  const X = addPoints(cR, rBase)
  const cD = scalarmult(input.D, input.c)
  const rA = scalarmult(input.A, input.r)
  if (!X || !cD || !rA) return false
  const Y = addPoints(cD, rA)
  if (!Y) return false
  const c2 = challenge(input.version, input.prefix, input.D, X, Y, input.R, input.A, input.B ?? ZERO_POINT)
  return equalBytes(c2, input.c)
}

export function generateTxProofSig(input: {
  version: 1 | 2
  prefix: Uint8Array
  R: Uint8Array
  A: Uint8Array
  B: Uint8Array | null
  D: Uint8Array
  secret: Uint8Array
}): { c: Uint8Array; r: Uint8Array } | null {
  const k = randomScalarBytes()
  const X = input.B ? scalarmult(input.B, k) : scalarmultBase(k)
  const Y = scalarmult(input.A, k)
  if (!X || !Y) return null
  const c = challenge(input.version, input.prefix, input.D, X, Y, input.R, input.A, input.B ?? ZERO_POINT)
  const r = scMulSub(k, c, input.secret)
  if (!r) return null
  return { c, r }
}

function encodeProof(kind: TxProofKind, shared: Uint8Array[], signatures: { c: Uint8Array; r: Uint8Array }[]): string {
  let out = kind
  for (let i = 0; i < shared.length; i++) {
    out += encodeMoneroBase58(shared[i]!)
    out += encodeMoneroBase58(concatBytes(signatures[i]!.c, signatures[i]!.r))
  }
  return out
}

export function generateOutProof(input: {
  tx: PayPublicTx
  txKey: string
  address: string
  message?: string
}): string | { error: string } {
  const secret = hexToBytes(input.txKey.trim().toLowerCase())
  if (!secret || secret.length !== 32 || scalarFromBytes(secret) === null) return { error: 'bad-key' }
  const keys = payAddressKeys(input.address)
  if (!keys) return { error: 'bad-address' }
  const extra = parseTxExtra(input.tx.extra)
  if (!extra) return { error: 'bad-tx' }
  const prefix = prefixHash(input.tx.txid, input.message ?? '')
  if (!prefix) return { error: 'bad-tx' }
  const subaddress = moneroAddressKind(input.address.trim()) === 'subaddress'
  const pubs = [extra.txPub, ...extra.additional]
  const secrets = [secret]
  if (pubs.length !== 1) return { error: 'need-additional-keys' }

  const shared: Uint8Array[] = []
  const signatures: { c: Uint8Array; r: Uint8Array }[] = []
  for (let i = 0; i < pubs.length; i++) {
    const D = scalarmult(keys.view, secrets[i]!)
    const R = pubs[i]!
    const expected = subaddress ? scalarmult(keys.spend, secrets[i]!) : scalarmultBase(secrets[i]!)
    if (!D || !expected || !equalBytes(expected, R)) return { error: 'bad-key' }
    const sig = generateTxProofSig({
      version: 2,
      prefix,
      R,
      A: keys.view,
      B: subaddress ? keys.spend : null,
      D,
      secret: secrets[i]!
    })
    if (!sig) return { error: 'bad-key' }
    shared.push(D)
    signatures.push(sig)
  }
  return encodeProof('OutProofV2', shared, signatures)
}

export function checkPaymentProof(input: {
  tx: PayPublicTx
  address: string
  proof: string
  message?: string
}): TxProofCheck | { error: string } {
  const proof = input.proof.trim()
  const parsed = parseKind(proof)
  if (!parsed) return { error: 'bad-proof' }
  const decoded = decodeProofBody(proof, parsed.headerLen)
  if (!decoded) return { error: 'bad-proof' }
  const keys = payAddressKeys(input.address)
  if (!keys) return { error: 'bad-address' }
  const extra = parseTxExtra(input.tx.extra)
  if (!extra) return { error: 'bad-tx' }
  const prefix = prefixHash(input.tx.txid, input.message ?? '')
  if (!prefix) return { error: 'bad-tx' }

  const additional = extra.additional
  if (decoded.shared.length !== additional.length + 1) return { error: 'bad-proof' }

  const subaddress = moneroAddressKind(input.address.trim()) === 'subaddress'
  const spend = subaddress ? keys.spend : null
  const good: boolean[] = []

  const txPubs = [extra.txPub, ...additional]
  for (let i = 0; i < decoded.shared.length; i++) {
    const raw = txPubs[i]
    if (!raw) {
      good.push(false)
      continue
    }
    const txPub = parsed.outbound ? raw : clearTorsion(raw)
    if (!txPub) {
      good.push(false)
      continue
    }
    const R = parsed.outbound ? txPub : keys.view
    const A = parsed.outbound ? keys.view : txPub
    good.push(
      checkTxProofSig({
        version: parsed.version,
        prefix,
        R,
        A,
        B: spend,
        D: decoded.shared[i]!,
        c: decoded.signatures[i]!.c,
        r: decoded.signatures[i]!.r
      })
    )
  }

  if (!good.some(Boolean)) return { error: 'bad-proof' }

  const primary = good[0] ? derivationFromSharedSecret(decoded.shared[0]!) : new Uint8Array(32)
  if (!primary) return { error: 'bad-proof' }
  const extraDerivations: Uint8Array[] = []
  for (let i = 1; i < decoded.shared.length; i++) {
    extraDerivations.push(good[i] ? (derivationFromSharedSecret(decoded.shared[i]!) ?? new Uint8Array(32)) : new Uint8Array(32))
  }
  const receivedPico = receivedFromDerivations(input.tx, primary, extraDerivations, keys.spend)
  return {
    kind: parsed.kind,
    receivedPico,
    received: picoToXmr(receivedPico),
    confirmations: input.tx.inPool ? 0 : input.tx.confirmations,
    inPool: input.tx.inPool
  }
}

export function proofLooksLikeReserveOrSpend(value: string): 'reserve' | 'spend' | null {
  const text = value.trim()
  if (text.startsWith('ReserveProofV1') || text.startsWith('ReserveProofV2')) return 'reserve'
  if (text.startsWith('SpendProofV1')) return 'spend'
  return null
}

export function proofFingerprint(proof: string): string {
  return bytesToHex(keccak(new TextEncoder().encode(proof.trim()))).slice(0, 16)
}
