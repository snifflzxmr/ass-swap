import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { MAX_SANE_FEE, SendVerificationError, verifyBuiltSend, type CheckedTx } from '../src/lib/xmr-wallet/verify-send.ts'
import { openVault, packWalletData, sealVault, unpackWalletData } from '../src/lib/xmr-wallet/vault.ts'
import { moneroReceiveUri, parseMoneroUri } from '../src/lib/xmr-wallet/uri.ts'
import { defaultNodeUri, ASS_NODE_ONION_URI } from '../src/lib/xmr-wallet/nodes.ts'

const OWN = '4' + 'A'.repeat(94)
const OWN_SUB = '8' + 'B'.repeat(94)
const DEST = '4' + 'C'.repeat(94)
const ATTACKER = '4' + 'D'.repeat(94)
const XMR = 1_000_000_000_000n

function tx(overrides: Partial<CheckedTx> = {}): CheckedTx {
  return {
    fee: 30_000_000n,
    destinations: [{ address: DEST, amount: XMR }],
    changeAddress: OWN,
    changeAmount: 4n * XMR,
    inputSum: XMR + 4n * XMR + 30_000_000n,
    ...overrides
  }
}

test('a normal send with change back to the wallet passes', () => {
  const result = verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [tx()], [OWN, OWN_SUB])
  assert.equal(result.paid, XMR)
  assert.equal(result.change, 4n * XMR)
  assert.equal(result.fee, 30_000_000n)
  assert.equal(result.total, XMR + 30_000_000n)
})

test('change sent to another address is refused', () => {
  assert.throws(
    () => verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [tx({ changeAddress: ATTACKER })], [OWN]),
    (error: unknown) => error instanceof SendVerificationError && /change/.test((error as Error).message)
  )
})

test('change listed as an output to another address is refused', () => {
  const bad = tx({
    destinations: [
      { address: DEST, amount: XMR },
      { address: ATTACKER, amount: 4n * XMR }
    ],
    changeAmount: 0n,
    changeAddress: null
  })
  assert.throws(() => verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [bad], [OWN]), /did not enter/)
})

test('change to one of our own subaddresses passes', () => {
  const ok = tx({ changeAddress: OWN_SUB })
  assert.equal(verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [ok], [OWN, OWN_SUB]).change, 4n * XMR)
})

test('a different amount than requested is refused', () => {
  assert.throws(() => verifyBuiltSend({ kind: 'send', address: DEST, amount: 2n * XMR }, [tx()], [OWN]), /amount/)
})

test('a different destination than requested is refused', () => {
  assert.throws(() => verifyBuiltSend({ kind: 'send', address: ATTACKER, amount: XMR }, [tx()], [OWN]), SendVerificationError)
})

test('an unreasonable fee is refused', () => {
  assert.throws(() => verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [tx({ fee: MAX_SANE_FEE + 1n, inputSum: null })], [OWN]), /fee/)
  assert.throws(() => verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [tx({ fee: 0n, inputSum: null })], [OWN]), /fee/)
})

test('inputs and outputs that do not balance are refused', () => {
  assert.throws(() => verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [tx({ inputSum: 20n * XMR })], [OWN]), /balance/)
})

test('a split send across two transactions must add up to the amount', () => {
  const half = tx({ destinations: [{ address: DEST, amount: XMR / 2n }], inputSum: XMR / 2n + 4n * XMR + 30_000_000n })
  const result = verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [half, half], [OWN])
  assert.equal(result.txCount, 2)
  assert.throws(() => verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [half], [OWN]), /amount/)
})

test('sweep pays only the destination and returns change home', () => {
  const swept = tx({ destinations: [{ address: DEST, amount: 5n * XMR }], changeAmount: 0n, inputSum: 5n * XMR + 30_000_000n })
  assert.equal(verifyBuiltSend({ kind: 'sweep', address: DEST }, [swept], [OWN]).paid, 5n * XMR)
  const stolen = tx({ destinations: [{ address: DEST, amount: 5n * XMR }], changeAddress: ATTACKER, changeAmount: XMR, inputSum: null })
  assert.throws(() => verifyBuiltSend({ kind: 'sweep', address: DEST }, [stolen], [OWN]), /change/)
})

test('no transactions or no own addresses is refused', () => {
  assert.throws(() => verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [], [OWN]), SendVerificationError)
  assert.throws(() => verifyBuiltSend({ kind: 'send', address: DEST, amount: XMR }, [tx()], []), /no addresses/)
})

test('the Argon2id vault seals and opens wallet data only with the right password', async () => {
  const keys = new Uint8Array([1, 2, 3, 4, 5])
  const cache = new Uint8Array(1000).map((_, i) => i % 251)
  const envelope = await sealVault('correct horse battery', packWalletData(keys, cache))
  assert.equal(envelope.kdf, 'argon2id')
  const opened = unpackWalletData(await openVault('correct horse battery', envelope))
  assert.deepEqual(Array.from(opened.keys), Array.from(keys))
  assert.deepEqual(Array.from(opened.cache), Array.from(cache))
  await assert.rejects(() => openVault('wrong password', envelope), /Wrong password/)
})

test('payment requests carry amount and description and parse back', () => {
  const uri = moneroReceiveUri(DEST, '1.25', 'Invoice 7')
  assert.equal(uri, 'monero:' + DEST + '?tx_amount=1.25&tx_description=Invoice%207')
  assert.deepEqual(parseMoneroUri(uri), { address: DEST, amount: '1.25', description: 'Invoice 7' })
  assert.equal(parseMoneroUri(DEST), null)
})

test('Ass Node is the default on the onion mirror', () => {
  assert.equal(defaultNodeUri('mainnet', 'asswap45a2rpxopzg3cxnzlnagbued2mhurof4jrphde5v7rlupjqoqd.onion'), ASS_NODE_ONION_URI)
  assert.equal(defaultNodeUri('mainnet', 'www.ass-swap.io'), 'https://xmr-node.cakewallet.com:18081')
})

test('Ass Wallet branding is in place and the old hero leaf is gone', () => {
  const page = readFileSync(new URL('../src/app/wallet/page.tsx', import.meta.url), 'utf8')
  const ui = readFileSync(new URL('../src/components/xmr-wallet/wallet-app.tsx', import.meta.url), 'utf8')
  const menu = readFileSync(new URL('../src/components/global-menu/global-menu.tsx', import.meta.url), 'utf8')
  assert.match(page, /title: 'Ass Wallet'/)
  assert.match(page, /og-ass-wallet\.png/)
  assert.match(ui, /ass-wallet\/logo-512/)
  assert.equal(ui.includes('cannabis-leaf-emboss.png'), false)
  assert.match(menu, /ass-wallet\/logo-256\.webp/)
  assert.match(ui, /Change back to this wallet/)
})
