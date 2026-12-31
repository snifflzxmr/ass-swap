import assert from 'node:assert/strict'
import test from 'node:test'
import { isRawCid, rawCid } from '../src/lib/tools/cid.ts'
import { decodeStoreFragment, encodeStoreFragment } from '../src/lib/tools/distributed-store.ts'

test('raw CID matches the Kubo raw block id and the restore fragment carries no key', () => {
  const bytes = new TextEncoder().encode('LEPVAULT-test-bytes')
  const cid = rawCid(bytes)
  assert.equal(cid, 'bafkreieqbsc2scxaeqrwlju2xjnpbwqtm7ebxpragg375c5uav3osifhii')
  assert.equal(isRawCid(cid), true)
  const fragment = encodeStoreFragment({
    cid,
    gateway: 'https://gateway.example',
    infoHash: '0123456789abcdef0123456789abcdef01234567',
    tracker: 'wss://tracker.example'
  })
  assert.equal(fragment.includes('pass'), false)
  assert.equal(fragment.includes('secret'), false)
  const parsed = decodeStoreFragment(`#${fragment}`)
  assert.equal(parsed?.cid, cid)
  assert.equal(parsed?.gateway, 'https://gateway.example')
  assert.equal(fragment.includes('key='), false)
})
