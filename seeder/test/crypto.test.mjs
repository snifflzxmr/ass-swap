import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeSeedCapability, decryptSignal, encryptSignal, random } from '../src/crypto.mjs'

test('signaling encrypts to the seed capability and rejects another key', () => {
  const secret = random(32)
  const other = random(32)
  const packed = encryptSignal(secret, { type: 'presence', role: 'seed' })
  assert.equal(decryptSignal(secret, packed).role, 'seed')
  assert.throws(() => decryptSignal(other, packed))
  assert.equal(decodeSeedCapability(`seed1.0123456789abcdef.${Buffer.from(secret).toString('hex')}`)?.sessionId, '0123456789abcdef')
})
