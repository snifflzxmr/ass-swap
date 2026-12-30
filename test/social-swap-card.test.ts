import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { siteHref } from '../src/lib/site-hosts.ts'

test('the Social swap card opens the main swap flow on clearnet and the onion path', () => {
  const card = readFileSync(new URL('../src/components/social/swap-card.tsx', import.meta.url), 'utf8')
  const shell = readFileSync(new URL('../src/components/social/shell.tsx', import.meta.url), 'utf8')
  assert.match(card, /Swap XMR/)
  assert.match(card, /socialHref\('\/'\)/)
  assert.match(shell, /SocialSwapCard/)
  assert.match(shell, /SocialSwapCard mobile/)

  assert.equal(
    siteHref('/', {
      requestHost: 'social.leprechaunswap.io',
      routingHost: 'social.leprechaunswap.io',
      previewName: null
    }),
    'https://www.leprechaunswap.io/'
  )
  assert.equal(
    siteHref('/', {
      requestHost: 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion',
      routingHost: 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion',
      previewName: null
    }),
    '/'
  )
  assert.equal(
    siteHref('/', {
      requestHost: 'localhost',
      routingHost: 'localhost',
      previewName: null
    }),
    '/'
  )
})
