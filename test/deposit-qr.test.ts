import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { depositPaymentUri, depositQrPayload, depositQrText, encodeDepositQr, qrSvgDataUrl } from '../src/lib/deposit-qr.ts'
import { inboundQrSvg } from '../src/lib/nojs/qr.ts'

const LTC = 'ltc1qszlynyyzug0ddj6wdnfmeczcchvyppv394ws0s'
const BTC = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('deposit QR payload is the trimmed address with no payment URI', () => {
  assert.equal(depositQrPayload(`  ${LTC}  `), LTC)
  assert.equal(depositQrPayload(LTC), LTC)
  assert.equal(depositQrPayload(`litecoin:${LTC}?amount=1.18001709`), LTC)
  assert.equal(depositQrPayload(`bitcoin:${BTC}?amount=0.5`), BTC)
  assert.equal(depositQrPayload('ethereum:0xabc@8453?value=1'), '0xabc')
  assert.equal(depositQrPayload('monero:4' + 'a'.repeat(94) + '?tx_amount=1.0002').startsWith('4'), true)
  assert.equal(depositQrPayload('zano:action=send&address=Zxabc&amount=100.5'), 'Zxabc')
  assert.equal(depositQrPayload(''), '')
  assert.equal(depositQrPayload('   '), '')
})

test('address-plus-amount mode encodes the payment URI with the exact deposit amount', () => {
  const uri = depositPaymentUri({ chain: 'LTC', address: LTC, amount: '1.18001709' })
  assert.equal(uri, `litecoin:${LTC}?amount=1.18001709`)
  assert.equal(depositQrText(LTC, 'address', uri), LTC)
  assert.equal(depositQrText(LTC, 'amount', uri), uri)
  assert.equal(depositPaymentUri({ chain: 'BTC', address: BTC, amount: '0.5' }), `bitcoin:${BTC}?amount=0.5`)
  assert.equal(depositPaymentUri({ chain: 'ETH', address: '0xabc', amount: '1.5', decimals: 18 }), 'ethereum:0xabc?value=1500000000000000000')
  assert.equal(depositPaymentUri({ chain: 'XMR', address: '4' + 'a'.repeat(94), amount: '1.00020002' }), `monero:4${'a'.repeat(94)}?tx_amount=1.00020002`)
})

test('a payment-URI address draws the same no-js QR as the bare address', () => {
  const bare = inboundQrSvg(LTC)
  const uri = inboundQrSvg(`litecoin:${LTC}?amount=1.18001709`)
  assert.equal(uri, bare)
  assert.equal(bare.includes(LTC), false)
  assert.equal(bare.includes('litecoin:'), false)
  assert.equal(bare.includes('amount='), false)
})

test('swap deposit screens encode the bare address, not an aggregator payment QR', () => {
  const instant = read('src/components/swap/instant-swap-dialog.tsx')
  const screen = read('src/components/swap/instant-swap.tsx')
  const routed = read('src/components/swap/routed-swap-dialog.tsx')
  const cancel = read('src/components/swap/swap-limit-cancel.tsx')
  const helper = read('src/lib/deposit-qr.ts')

  for (const source of [instant, screen, routed, cancel]) {
    assert.match(source, /depositQr(Payload|DataUrl)/)
    assert.doesNotMatch(source, /qr_code_data_url/)
    assert.doesNotMatch(source, /qrCodeDataURL/)
    assert.doesNotMatch(source, /moneroPaymentUri/)
    assert.doesNotMatch(source, /zanoPaymentUri/)
    assert.doesNotMatch(source, /deposit\.uri/)
  }

  assert.match(helper, /no `scheme:` prefix/)
  assert.match(screen, /CopyButton text=\{depositAddress\}/)
  assert.match(screen, /CopyButton text=\{channel\.memo\}/)
  assert.match(screen, /<img/)
  assert.doesNotMatch(screen, /from 'next\/image'/)
  assert.match(screen, /qrPayload/)
})

test('private deposit QR encodes the exchange address and stays on the deposit screen helpers', () => {
  const screen = read('src/components/swap/instant-swap.tsx')
  const dialog = read('src/components/swap/instant-swap-dialog.tsx')
  assert.match(dialog, /isPrivateProvider\(provider\)/)
  assert.match(dialog, /depositQrDataUrl\(qrText\)/)
  assert.match(dialog, /depositQrPayload\(quote\.inboundAddress\)/)
  assert.match(screen, /isPrivateProvider\(channel\.provider\)/)
  assert.match(screen, /depositQrPayload\(channel\.address\)/)
  assert.match(screen, /encodeDepositQr\(qrPayload\)/)
  assert.equal(depositQrPayload('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'), 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh')
  assert.equal(depositQrText('4' + 'a'.repeat(94), 'address', `monero:4${'a'.repeat(94)}?tx_amount=1`), '4' + 'a'.repeat(94))
})

test('deposit QR toggle defaults to address only and can switch to address plus amount', () => {
  const screen = read('src/components/swap/instant-swap.tsx')
  const routed = read('src/components/swap/routed-swap-dialog.tsx')
  const en = read('src/i18n/messages/en.json')

  assert.match(en, /"qrModeAddress": "Address only"/)
  assert.match(en, /"qrModeAmount": "Address \+ amount"/)
  assert.match(en, /use Address only for THORWallet/)

  for (const source of [screen, routed]) {
    assert.match(source, /qrModeAddress/)
    assert.match(source, /qrModeAmount/)
    assert.match(source, /qrModeHint/)
    assert.match(source, /useState<DepositQrMode>\('address'\)/)
    assert.match(source, /depositQrText/)
  }
})

test('memoless deposit screen warns about the exact amount and can reveal the swap memo', () => {
  const screen = read('src/components/swap/instant-swap.tsx')
  const dialog = read('src/components/swap/instant-swap-dialog.tsx')
  const cancel = read('src/components/swap/swap-limit-cancel.tsx')
  const history = read('src/components/header/transaction-history-dialog.tsx')
  const en = read('src/i18n/messages/en.json')

  assert.match(en, /"exactAmountTitle": "Send the exact 8-decimal amount"/)
  assert.match(en, /Do not use Max/)
  assert.match(en, /refunds the deposit minus a refund fee/)
  assert.match(en, /"showOpReturnMemo": "Using a wallet that supports memos\? Show OP_RETURN memo"/)
  assert.match(en, /exact trailing digits are not required/)

  assert.match(screen, /instant\.exactAmountTitle/)
  assert.match(screen, /instant\.exactAmountWarning/)
  assert.match(screen, /instant\.showOpReturnMemo/)
  assert.match(screen, /instant\.opReturnMemoNote/)
  assert.match(screen, /CopyButton text=\{opReturnMemo\}/)
  assert.match(screen, /<details /)

  assert.match(dialog, /memoless: true/)
  assert.match(dialog, /opReturnMemo: sellingXmr \? undefined : quote\.memo/)
  assert.match(cancel, /opReturnMemo: memo/)
  assert.match(history, /opReturnMemo: tx\.opReturnMemo/)
})

test('paper wallet and pay invoice QR payloads stay on their own helpers', () => {
  const paper = read('src/lib/paper-wallet/qr.ts')
  const pay = read('src/components/pay/pay-panel.tsx')
  assert.doesNotMatch(paper, /depositQrPayload/)
  assert.match(pay, /paymentUri/)
  assert.match(pay, /encodeDepositQr\(uri\)/)
  assert.doesNotMatch(pay, /toDataURL/)
})

test('deposit QR encodes as an SVG data URL without canvas readback', async () => {
  const helper = read('src/lib/deposit-qr.ts')
  assert.doesNotMatch(helper, /toDataURL\(/)
  assert.doesNotMatch(helper, /getImageData\(/)
  assert.match(helper, /qrSvg/)
  const addressUrl = await encodeDepositQr(LTC)
  const amountUrl = qrSvgDataUrl(`litecoin:${LTC}?amount=1.18001709`)
  assert.equal(addressUrl.startsWith('data:image/svg+xml'), true)
  assert.equal(amountUrl.startsWith('data:image/svg+xml'), true)
  assert.notEqual(addressUrl, amountUrl)
  const svg = decodeURIComponent(addressUrl.slice(addressUrl.indexOf(',') + 1))
  assert.match(svg, /<svg /)
  assert.equal(svg.includes(LTC), false)
  assert.equal(svg.includes('litecoin:'), false)
})
