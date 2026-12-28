import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { encodeDepositQr, qrSvg } from '../src/lib/deposit-qr.ts'
import { inboundQrSvg } from '../src/lib/nojs/qr.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const png = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url))

const LTC = 'ltc1qszlynyyzug0ddj6wdnfmeczcchvyppv394ws0s'

test('deposit QR, pay QR, and fortune assets do not read canvas pixels', () => {
  const helper = read('src/lib/deposit-qr.ts')
  const logo = read('src/lib/site-logo.ts')
  const pay = read('src/components/pay/pay-panel.tsx')
  const instant = read('src/components/swap/instant-swap.tsx')
  const routed = read('src/components/swap/routed-swap-dialog.tsx')
  const dialog = read('src/components/swap/instant-swap-dialog.tsx')
  const cancel = read('src/components/swap/swap-limit-cancel.tsx')
  const fortune = read('src/lib/fortune-export.ts')

  for (const source of [helper, logo, pay, instant, routed, dialog, cancel]) {
    assert.doesNotMatch(source, /toDataURL\(/)
    assert.doesNotMatch(source, /getImageData\(/)
    assert.doesNotMatch(source, /toBlob\(/)
  }

  assert.match(helper, /data:image\/svg\+xml/)
  assert.match(pay, /encodeDepositQr\(uri\)/)
  assert.match(instant, /encodeDepositQr\(qrPayload\)/)
  assert.match(routed, /encodeDepositQr\(depositQrText/)
  assert.match(dialog, /depositQrDataUrl/)
  assert.match(cancel, /depositQrDataUrl/)
  assert.match(logo, /\/mascot\.png/)
  assert.match(logo, /\/cannabis-leaf-gold\.png/)
  assert.match(fortune, /canvasReadbackSafe/)
  assert.match(fortune, /canvas readback blocked/)
})

test('fortune and receipt mascot images are pre-made transparent PNGs', () => {
  for (const path of ['public/mascot.png', 'public/cannabis-leaf-gold.png']) {
    const bytes = png(path)
    assert.equal(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true)
  }
})

test('address and address-plus-amount QR payloads stay distinct SVG drawings', async () => {
  const address = await encodeDepositQr(LTC)
  const amount = await encodeDepositQr(`litecoin:${LTC}?amount=1.18001709`)
  assert.equal(address.startsWith('data:image/svg+xml;charset=utf-8,'), true)
  assert.equal(amount.startsWith('data:image/svg+xml;charset=utf-8,'), true)
  assert.notEqual(address, amount)
  assert.equal(qrSvg(LTC), inboundQrSvg(LTC))
  assert.equal(decodeURIComponent(address.split(',')[1] ?? '').includes(LTC), false)
})

test('swap deposit screens still offer the address-only toggle', () => {
  const screen = read('src/components/swap/instant-swap.tsx')
  const routed = read('src/components/swap/routed-swap-dialog.tsx')
  for (const source of [screen, routed]) {
    assert.match(source, /qrModeAddress/)
    assert.match(source, /qrModeAmount/)
    assert.match(source, /useState<DepositQrMode>\('address'\)/)
  }
})
