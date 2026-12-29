import assert from 'node:assert/strict'
import test from 'node:test'
import { quoteCountdown, readableQuoteExpiry } from '../src/lib/social/verified-expiry.ts'

test('verified quote expiry uses a countdown and a readable UTC fallback', () => {
  assert.equal(readableQuoteExpiry('2026-12-29T02:29:39.240Z'), '29 Dec 2026, 02:29 UTC')
  assert.equal(quoteCountdown('2026-12-29T02:29:39.240Z', Date.parse('2026-12-29T01:59:58.240Z')), 'expires in 29:41')
  assert.equal(quoteCountdown('2026-12-29T02:29:39.240Z', Date.parse('2026-12-29T02:29:39.240Z')), 'expired')
})
