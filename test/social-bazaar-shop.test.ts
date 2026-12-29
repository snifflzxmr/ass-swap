import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeBazaarShopUrl } from '../src/lib/social/bazaar-shop.ts'

test('Bazaar shop links accept only Leprechaun Bazaar URLs', () => {
  assert.equal(normalizeBazaarShopUrl(''), '')
  assert.equal(
    normalizeBazaarShopUrl('https://www.leprechaunswap.io/bazaar/seller/oak'),
    'https://www.leprechaunswap.io/bazaar/seller/oak'
  )
  assert.equal(
    normalizeBazaarShopUrl('https://leprechaunswap.io/bazaar/listing/lst_abc'),
    'https://leprechaunswap.io/bazaar/listing/lst_abc'
  )
  assert.equal(normalizeBazaarShopUrl('https://market.leprechaunswap.io/seller/oak'), 'https://market.leprechaunswap.io/seller/oak')
  assert.equal(
    normalizeBazaarShopUrl('http://leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion/bazaar/seller/oak'),
    'http://leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion/bazaar/seller/oak'
  )
  assert.equal(normalizeBazaarShopUrl('javascript:alert(1)'), null)
  assert.equal(normalizeBazaarShopUrl('data:text/html,hi'), null)
  assert.equal(normalizeBazaarShopUrl('https://evil.example/bazaar/seller/oak'), null)
  assert.equal(normalizeBazaarShopUrl('https://www.leprechaunswap.io/social'), null)
  assert.equal(normalizeBazaarShopUrl('http://www.leprechaunswap.io/bazaar/seller/oak'), null)
  assert.equal(normalizeBazaarShopUrl('https://www.leprechaunswap.io.evil.example/bazaar'), null)
})
