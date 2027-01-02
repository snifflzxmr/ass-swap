import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { formatXmr, parseXmrAmount } from '../src/lib/xmr-wallet/amount.ts'
import { ASS_NODE_DIRECT_ONION_URI, ASS_NODE_ONION_URI, defaultNodeUri, isOnionNodeUri, migrateStoredNodeUri, NODE_PRESETS, onionNodeBlockedReason } from '../src/lib/xmr-wallet/nodes.ts'
import { isMoneroReceiveUri, moneroReceiveUri } from '../src/lib/xmr-wallet/uri.ts'
import { contentSecurityPolicy } from '../src/lib/security-headers.ts'

test('XMR amounts use 12 decimal places', () => {
  assert.equal(formatXmr(0n), '0')
  assert.equal(formatXmr(1_000_000_000_000n), '1')
  assert.equal(formatXmr(1_500_000_000_000n), '1.5')
  assert.equal(parseXmrAmount('1.5'), 1_500_000_000_000n)
  assert.equal(parseXmrAmount('0.000000000001'), 1n)
  assert.equal(parseXmrAmount('1.1234567890123'), null)
})

test('receive QR payload is a monero URI', () => {
  const address = '4'.padEnd(95, 'A')
  const uri = moneroReceiveUri(address, '1.25')
  assert.equal(uri, `monero:${address}?tx_amount=1.25`)
  assert.equal(isMoneroReceiveUri(uri), true)
  assert.equal(moneroReceiveUri(address), `monero:${address}`)
})

test('node presets include the requested remotes and onion nodes stay blocked on HTTPS', () => {
  assert.equal(defaultNodeUri('mainnet'), 'https://xmr-node.cakewallet.com:18081')
  assert.equal(defaultNodeUri('stagenet'), 'https://xmr.nodely.dev:38089')
  assert.equal(NODE_PRESETS.some(preset => preset.uri === 'https://node.sethforprivacy.com'), true)
  assert.equal(
    NODE_PRESETS.some(preset => preset.uri === 'http://sfprpc5klzs5vyitq2mrooicgk2wcs5ho2nm3niqduvzn5o6ylaslaqd.onion:18089'),
    true
  )
  assert.equal(
    NODE_PRESETS.some(preset => preset.uri === ASS_NODE_ONION_URI),
    true
  )
  const onion = 'http://t26mmhgdixsjxtsivsbyn2v67jdkh65dgfcbokquhco45rxudndv6myd.onion:18089'
  assert.equal(isOnionNodeUri(onion), true)
  assert.match(onionNodeBlockedReason(onion, 'https:', 'www.ass-swap.io') ?? '', /Tor/)
  assert.equal(onionNodeBlockedReason(onion, 'http:', 'example.onion'), null)
  assert.equal(migrateStoredNodeUri(ASS_NODE_DIRECT_ONION_URI, 'asswap45a2rpxopzg3cxnzlnagbued2mhurof4jrphde5v7rlupjqoqd.onion'), ASS_NODE_ONION_URI)
  assert.equal(migrateStoredNodeUri(ASS_NODE_DIRECT_ONION_URI, 'www.ass-swap.io'), ASS_NODE_DIRECT_ONION_URI)
})

test('wallet CSP allows WASM and the HTTPS node presets without dropping A+ headers', () => {
  const previous = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    const app = contentSecurityPolicy(false, 'test-nonce')
    assert.match(app, /'wasm-unsafe-eval'/)
    assert.equal(app.includes("'unsafe-eval'"), false)
    assert.match(app, /https:\/\/xmr-node\.cakewallet\.com:18081/)
    assert.match(app, /worker-src 'self' blob:/)
  } finally {
    process.env.NODE_ENV = previous
  }
})

test('the wallet page is part of this app and uses the Ass Wallet logo', () => {
  const page = readFileSync(new URL('../src/app/wallet/page.tsx', import.meta.url), 'utf8')
  const ui = readFileSync(new URL('../src/components/xmr-wallet/wallet-app.tsx', import.meta.url), 'utf8')
  const header = readFileSync(new URL('../src/components/header/header.tsx', import.meta.url), 'utf8')
  assert.match(page, /XmrWalletApp/)
  assert.match(page, /<Header \/>/)
  assert.match(page, /<Footer \/>/)
  assert.match(ui, /ass-wallet\/logo-512/)
  assert.equal(ui.includes('cannabis-leaf'), false)
  assert.match(header, /\/wallet/)
  assert.match(readFileSync(new URL('../src/components/footer/footer.tsx', import.meta.url), 'utf8'), /Powered by/)
  const leaf = readFileSync(new URL('../public/cannabis-leaf-emboss.png', import.meta.url))
  assert.equal(leaf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(ui.includes('bg-[#050505]'), false)
  assert.equal(ui.includes('rounded-[2rem]'), false)
})
