import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js'
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js'
import {
  corruptSafeItem,
  createSafe,
  exportSharePublic,
  exportShareSecret,
  generateShareKeys,
  inspectSafe,
  openSharedItem,
  shareItem,
  unlockSafe,
  validateMoneroSeed
} from '../src/lib/tools/safe-vault.ts'
import { encapsulateHybrid, decapsulateHybrid, generateHybridKem, generateHybridSign, signHybrid, verifyHybrid } from '../src/lib/tools/pq.ts'
import { mnemonicFromSeed } from '../src/lib/paper-wallet/crypto.ts'

const VECTORS = JSON.parse(readFileSync(new URL('./fixtures/pq-acvp.json', import.meta.url), 'utf8')) as {
  mlkemKeygen: { d: string; z: string; ek: string; dk: string }
  mlkemEncap: { ek: string; m: string; c: string; k: string }
  mldsaKeygen: { seed: string; pk: string; sk: string }
  mldsaSigver: { pk: string; message: string; context: string; signature: string }
}

const hex = (value: string) => Uint8Array.from(Buffer.from(value, 'hex'))
const toHex = (value: Uint8Array) => Buffer.from(value).toString('hex')

test('ML-KEM-768 and ML-DSA-65 match NIST ACVP vectors', () => {
  const kem = ml_kem768.keygen(Buffer.concat([Buffer.from(VECTORS.mlkemKeygen.d, 'hex'), Buffer.from(VECTORS.mlkemKeygen.z, 'hex')]))
  assert.equal(toHex(kem.publicKey), VECTORS.mlkemKeygen.ek.toLowerCase())
  assert.equal(toHex(kem.secretKey), VECTORS.mlkemKeygen.dk.toLowerCase())
  const enc = ml_kem768.encapsulate(hex(VECTORS.mlkemEncap.ek), hex(VECTORS.mlkemEncap.m))
  assert.equal(toHex(enc.cipherText), VECTORS.mlkemEncap.c.toLowerCase())
  assert.equal(toHex(enc.sharedSecret), VECTORS.mlkemEncap.k.toLowerCase())
  const dsa = ml_dsa65.keygen(hex(VECTORS.mldsaKeygen.seed))
  assert.equal(toHex(dsa.publicKey), VECTORS.mldsaKeygen.pk.toLowerCase())
  assert.equal(toHex(dsa.secretKey), VECTORS.mldsaKeygen.sk.toLowerCase())
  assert.equal(ml_dsa65.verify(hex(VECTORS.mldsaSigver.signature), hex(VECTORS.mldsaSigver.message), hex(VECTORS.mldsaSigver.pk), { context: hex(VECTORS.mldsaSigver.context) }), true)
})

test('hybrid KEM and signatures round-trip and reject a changed signature', () => {
  const kem = generateHybridKem()
  const sealed = encapsulateHybrid(kem.publicKey)
  assert.equal(toHex(decapsulateHybrid(kem.secretKey, kem.publicKey, sealed.cipher)), toHex(sealed.shared))
  const keys = generateHybridSign()
  const message = new TextEncoder().encode('vault')
  const signature = signHybrid(keys.secretKey, message)
  assert.equal(verifyHybrid(keys.publicKey, message, signature), true)
  signature.mldsa[0] ^= 1
  assert.equal(verifyHybrid(keys.publicKey, message, signature), false)
})

test('personal vault round-trip, corrupt item, and passphrase rotation', async () => {
  const seed = mnemonicFromSeed(new Uint8Array(32).fill(7)).join(' ')
  assert.equal(validateMoneroSeed(seed), null)
  assert.equal(validateMoneroSeed('abandon '.repeat(25)) !== null, true)
  const items = [
    { id: 'note1', kind: 'note' as const, name: 'note', folder: 'Inbox', tags: ['a'], mime: 'text/plain', updatedAt: 1, bytes: new TextEncoder().encode('hello') },
    { id: 'sec1', kind: 'secret' as const, name: 'seed', folder: 'Inbox', tags: [], mime: 'application/json', updatedAt: 1, bytes: new Uint8Array(), secret: { seed } }
  ]
  const blob = await createSafe('correct horse battery staple', null, items)
  assert.equal(inspectSafe(blob).status, 'Locked')
  const opened = await unlockSafe(blob, 'correct horse battery staple', null)
  assert.equal(opened.health.status, 'Healthy')
  assert.equal(new TextDecoder().decode(opened.items[0]!.bytes), 'hello')
  assert.equal(opened.items[1]!.secret?.seed, seed)
  const rotated = await createSafe('another long passphrase!', null, opened.items)
  const again = await unlockSafe(rotated, 'another long passphrase!', null)
  assert.equal(again.items.length, 2)
  await assert.rejects(() => unlockSafe(blob, 'wrong passphrase!!', null))
  const broken = blob.slice()
  broken[20] ^= 1
  await assert.rejects(() => unlockSafe(broken, 'correct horse battery staple', null))
  const oneBad = corruptSafeItem(blob, 1)
  const partial = await unlockSafe(oneBad, 'correct horse battery staple', null)
  assert.equal(partial.items.length, 1)
  assert.equal(partial.health.itemHealth.some(row => row.status === 'Corrupted'), true)
  assert.equal(partial.health.itemHealth.some(row => row.status === 'Healthy'), true)
  const keyed = await createSafe('correct horse battery staple', new TextEncoder().encode('keyfile-bytes'), items)
  await assert.rejects(() => unlockSafe(keyed, 'correct horse battery staple', null))
  const withKey = await unlockSafe(keyed, 'correct horse battery staple', new TextEncoder().encode('keyfile-bytes'))
  assert.equal(withKey.items.length, 2)
  const mobile = await createSafe('correct horse battery staple', null, items, { params: { memoryKiB: 19 * 1024, time: 2, parallel: 1 } })
  assert.equal(inspectSafe(mobile).memoryKiB, 19 * 1024)
  assert.equal(inspectSafe(mobile).time, 2)
  assert.equal(inspectSafe(mobile).weak, false)
  const mobileOpen = await unlockSafe(mobile, 'correct horse battery staple', null)
  assert.equal(mobileOpen.items.length, 2)
  const keys = generateShareKeys()
  const shared = shareItem(opened.items[0]!, exportSharePublic(keys), keys)
  const openedShare = openSharedItem(shared, exportShareSecret(keys))
  assert.equal(new TextDecoder().decode(openedShare.bytes), 'hello')
})
