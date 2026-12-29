import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { hidesSupportDock } from '../src/lib/support-dock.ts'

const www = { requestHost: 'www.leprechaunswap.io', routingHost: 'www.leprechaunswap.io', previewName: null }
const market = { requestHost: 'market.leprechaunswap.io', routingHost: 'market.leprechaunswap.io', previewName: null }
const track = { requestHost: 'track.leprechaunswap.io', routingHost: 'track.leprechaunswap.io', previewName: null }
const developers = { requestHost: 'developers.leprechaunswap.io', routingHost: 'developers.leprechaunswap.io', previewName: null }
const social = { requestHost: 'social.leprechaunswap.io', routingHost: 'social.leprechaunswap.io', previewName: null }
const onion = {
  requestHost: 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion',
  routingHost: 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion',
  previewName: null
}

test('the support dock decision is the same for the server path and the browser path', () => {
  assert.equal(hidesSupportDock('/', www), true)
  assert.equal(hidesSupportDock('/', market), false)
  assert.equal(hidesSupportDock('/bazaar', market), false)
  assert.equal(hidesSupportDock('/', track), false)
  assert.equal(hidesSupportDock('/track', track), false)
  assert.equal(hidesSupportDock('/', developers), false)
  assert.equal(hidesSupportDock('/developers', developers), false)
  assert.equal(hidesSupportDock('/', social), true)
  assert.equal(hidesSupportDock('/social', social), true)
  assert.equal(hidesSupportDock('/', onion), true)
  assert.equal(hidesSupportDock('/widget', www), true)
  assert.equal(hidesSupportDock('/sell-btc-buy-eth', www), true)
  assert.equal(hidesSupportDock('/', { requestHost: 'localhost', routingHost: 'market.leprechaunswap.io', previewName: 'market' }), false)
})

test('the support dock reads the server host and never window during render', () => {
  const source = readFileSync(new URL('../src/components/telegram-support-button.tsx', import.meta.url), 'utf8')
  const helper = readFileSync(new URL('../src/lib/support-dock.ts', import.meta.url), 'utf8')
  assert.match(source, /useSiteHost/)
  assert.match(source, /hidesSupportDock/)
  assert.equal(source.includes('window.location'), false)
  assert.equal(helper.includes('window.'), false)
  assert.match(helper, /social\.leprechaunswap\.io/)
})
