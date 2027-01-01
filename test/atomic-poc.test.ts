import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fallbackSnapshot, offersForTaker, parseOrderBook, truncateMaker } from '../src/lib/atomic/orderbook.ts'
import { ATOMIC_PAIRS } from '../src/lib/atomic/pairs.ts'
import { estimateSettlementMinutes, swapSteps } from '../src/lib/atomic/swap-flow.ts'

test('the fallback book covers the POC XMR pairs', () => {
  const book = fallbackSnapshot()
  assert.equal(book.source, 'fallback')
  assert.ok(book.offers.length > 0)
  assert.ok(offersForTaker(book.offers, 'BTC', 'XMR').length > 0)
  assert.ok(offersForTaker(book.offers, 'XMR', 'BTC').length > 0)
  assert.ok(offersForTaker(book.offers, 'LTC', 'XMR').length > 0)
  assert.ok(offersForTaker(book.offers, 'XMR', 'LTC').length > 0)
  // Thin EVM books can be empty on one side; the UI handles that.
  for (const pair of ATOMIC_PAIRS) {
    assert.ok(Array.isArray(offersForTaker(book.offers, pair.send, pair.receive)))
  }
})

test('live books drop expired offers and keep XMR pairs', () => {
  const now = 1_800_000_000
  const book = parseOrderBook(
    {
      timestamp: now,
      updated_at: 'test',
      active_offers: 1,
      offers: [
        {
          msg_id: 'live',
          timestamp: now - 10,
          coin_from: 'XMR',
          coin_to: 'BTC',
          amount_from_str: '2',
          amount_to_str: '0.016',
          min_bid_amount_str: '0.1',
          swap_type: 5,
          amount_negotiable: true,
          auto_accept_type: 1,
          time_valid: 600,
          rate: 0.008,
          addr_from: 'Pabcdefghijklmnopqrstuvwxyz123',
          seen_on: ['smsg']
        },
        {
          msg_id: 'expired',
          timestamp: now - 1000,
          coin_from: 'XMR',
          coin_to: 'BTC',
          amount_from_str: '1',
          amount_to_str: '0.008',
          min_bid_amount_str: '0.1',
          swap_type: 5,
          time_valid: 10,
          addr_from: 'Pexpiredxxxxxxxxxxxxxxxxxxxx',
          seen_on: ['nostr']
        }
      ]
    },
    'live',
    now
  )
  assert.equal(book.offers.length, 1)
  assert.equal(book.offers[0]?.id, 'live')
  assert.equal(offersForTaker(book.offers, 'BTC', 'XMR').length, 1)
  assert.equal(truncateMaker('Pabcdefghijklmnopqrstuvwxyz123'), 'Pabcde…z123')
})

test('the simulated swap has eight protocol steps and a slow XMR wait', () => {
  const steps = swapSteps('BTC', 'XMR')
  assert.equal(steps.length, 8)
  assert.equal(steps[0]?.message, 'OfferMessage')
  assert.equal(steps[7]?.message, 'on-chain settlement')
  assert.equal(steps[4]?.wait?.coin, 'XMR')
  assert.equal(steps[4]?.wait?.needed, 10)
  const estimate = estimateSettlementMinutes('BTC', 'XMR')
  assert.ok(estimate.low >= 10)
  assert.ok(estimate.high > estimate.low)
})

test('the atomic POC page stays non-custodial and does not call kyc.rip', () => {
  const page = readFileSync(new URL('../src/app/atomic/page.tsx', import.meta.url), 'utf8')
  const ui = readFileSync(new URL('../src/components/atomic/atomic-poc.tsx', import.meta.url), 'utf8')
  const book = readFileSync(new URL('../src/lib/atomic/orderbook.ts', import.meta.url), 'utf8')
  const combined = `${page}\n${ui}\n${book}`
  assert.match(page, /AtomicPoc/)
  assert.match(ui, /CannabisLeaf/)
  assert.match(ui, /does not custody funds/)
  assert.match(ui, /Exploratory proof of concept/)
  assert.equal(/kyc\.rip|analytics|gtag|audited|military-grade|Swiss-grade/i.test(combined), false)
  assert.match(book, /orderbook\.basicswapdex\.com\/orderbook\.json/)
  assert.match(book, /credentials: 'omit'/)
})
