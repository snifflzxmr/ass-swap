import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { depositQrPayload } from '../src/lib/deposit-qr.ts'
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

  assert.match(helper, /trimmed address alone/)
  assert.match(screen, /CopyButton text=\{depositAddress\}/)
  assert.match(screen, /CopyButton text=\{channel\.memo\}/)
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
  assert.match(pay, /toDataURL\(uri/)
})
