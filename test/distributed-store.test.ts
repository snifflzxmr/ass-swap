import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeStoreFragment, encodeStoreFragment, PUBLIC_WEBTORRENT_TRACKERS } from '../src/lib/tools/distributed-store.ts'

test('the restore fragment carries the infohash and trackers, and no key', () => {
  const infoHash = '0123456789abcdef0123456789abcdef01234567'
  const fragment = encodeStoreFragment({
    infoHash,
    trackers: ['wss://tracker.example']
  })
  assert.equal(fragment.includes('pass'), false)
  assert.equal(fragment.includes('secret'), false)
  assert.equal(fragment.includes('key='), false)
  assert.equal(fragment.includes('gw='), false)
  const parsed = decodeStoreFragment(`#${fragment}`)
  assert.equal(parsed?.infoHash, infoHash)
  assert.deepEqual(parsed?.trackers, ['wss://tracker.example'])
})

test('a restore fragment with no tracker falls back to the public trackers', () => {
  const parsed = decodeStoreFragment('#lepstore1.0123456789abcdef0123456789abcdef01234567')
  assert.deepEqual(parsed?.trackers, [...PUBLIC_WEBTORRENT_TRACKERS])
})
