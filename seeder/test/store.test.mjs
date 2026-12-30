import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ciphertextOnly, openStore } from '../src/store.mjs'

test('the seeder store keeps ciphertext, expires it, and can remove a share', () => {
  const dir = mkdtempSync(join(tmpdir(), 'seeder-'))
  const store = openStore(dir, { quotaBytes: 10_000, maxFileBytes: 5_000, maxExpiryMs: 60_000 })
  const blob = Buffer.concat([Buffer.from('LEPDROP1'), Buffer.from('ciphertext-only')])
  store.put('0123456789abcdef', blob, Date.now() + 30_000)
  assert.equal(store.usage() > 0, true)
  assert.equal(store.list().length, 1)
  assert.equal(ciphertextOnly(dir), true)
  const got = store.get('0123456789abcdef')
  assert.equal(got.bytes.subarray(0, 8).toString(), 'LEPDROP1')
  store.remove('0123456789abcdef')
  assert.equal(store.list().length, 0)
  store.put('0123456789abcdef', blob, Date.now() - 1)
  store.sweep()
  assert.equal(readdirSync(dir).filter(name => name.endsWith('.bin')).length, 0)
  assert.throws(() => store.put('0123456789abcdef', Buffer.alloc(6000), Date.now() + 1000))
  void readFileSync
})
