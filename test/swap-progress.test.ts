import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  confirmationsFromStages,
  previewProgress,
  previewStateFromQuery,
  progressPreviewAllowed,
  progressFromCard,
  progressFromNode,
  progressFromPrivateOrder,
  progressFromPrivateStatus,
  progressFromTracker
} from '../src/lib/swap-progress.ts'

const HASH = 'ab'.repeat(32)
const OUT = 'cd'.repeat(32)

test('THORChain and Maya node stages map onto the labeled progress steps', () => {
  const awaiting = progressFromNode({ node: { stages: { inbound_observed: { started: false, completed: false } } } })
  assert.equal(awaiting.current, 'awaiting')
  assert.equal(awaiting.found, false)
  assert.equal(awaiting.steps[0]?.state, 'current')

  const detected = progressFromNode({
    node: {
      tx: { id: HASH, chain: 'BTC', coins: [{ asset: 'BTC.BTC', amount: '5000000' }] },
      stages: { inbound_observed: { started: true, completed: false, final_count: 2, pre_confirmation_count: 0 } }
    },
    via: 'thor'
  })
  assert.equal(detected.current, 'detected')
  assert.equal(detected.steps.find(step => step.id === 'awaiting')?.state, 'done')
  assert.equal(detected.confirmations?.total, 2)
  assert.equal(detected.confirmations?.current, 0)

  const confirming = progressFromNode({
    node: {
      tx: { id: HASH, chain: 'BTC', coins: [{ asset: 'BTC.BTC', amount: '5000000' }] },
      stages: {
        inbound_observed: { completed: true, final_count: 2, pre_confirmation_count: 1 },
        inbound_confirmation_counted: { completed: false, remaining_confirmation_seconds: 90 },
        inbound_finalised: { completed: false }
      }
    },
    via: 'maya'
  })
  assert.equal(confirming.current, 'confirming')
  assert.equal(confirming.via, 'maya')
  assert.equal(confirming.confirmations?.current, 1)
  assert.equal(confirming.confirmations?.total, 2)
  assert.equal(confirming.confirmations?.remainingSeconds, 90)
  assert.equal(confirming.etaSeconds, 90)
  assert.equal(confirming.steps.find(step => step.id === 'confirming')?.detail, '1/2')
  assert.equal(confirming.steps.find(step => step.id === 'confirming')?.state, 'current')

  const swapping = progressFromNode({
    node: {
      tx: { id: HASH, chain: 'BTC', coins: [{ asset: 'BTC.BTC', amount: '5000000' }] },
      planned_out_txs: [{ chain: 'ETH', coin: { asset: 'ETH.ETH', amount: '142000000' }, refund: false }],
      stages: {
        inbound_observed: { completed: true },
        inbound_confirmation_counted: { completed: true, remaining_confirmation_seconds: 0 },
        inbound_finalised: { completed: true },
        swap_status: { pending: true },
        swap_finalised: { completed: false }
      }
    }
  })
  assert.equal(swapping.current, 'swapping')
  assert.equal(swapping.received?.estimated, true)
  assert.equal(swapping.received?.amount, '1.42')

  const payout = progressFromNode({
    node: {
      tx: { id: HASH, chain: 'ETH', coins: [{ asset: 'ETH.ETH', amount: '100000000' }] },
      planned_out_txs: [{ chain: 'BTC', coin: { asset: 'BTC.BTC', amount: '2000000' }, refund: false }],
      stages: {
        inbound_observed: { completed: true },
        inbound_confirmation_counted: { completed: true },
        inbound_finalised: { completed: true },
        swap_finalised: { completed: true },
        outbound_delay: { completed: false },
        outbound_signed: { completed: false }
      }
    }
  })
  assert.equal(payout.current, 'payout')
  assert.equal(payout.steps.find(step => step.id === 'swapping')?.state, 'done')

  const complete = progressFromNode({
    node: {
      tx: { id: HASH, chain: 'LTC', coins: [{ asset: 'LTC.LTC', amount: '10618631000' }] },
      out_txs: [{ id: OUT, chain: 'TRON', coins: [{ asset: 'TRON.USDT-TR7N', amount: '449188211900' }], memo: `OUT:${HASH}` }],
      stages: {
        inbound_observed: { completed: true },
        inbound_confirmation_counted: { completed: true },
        inbound_finalised: { completed: true },
        swap_finalised: { completed: true },
        outbound_signed: { completed: true }
      }
    },
    action: {
      type: 'swap',
      status: 'success',
      in: [{ txID: HASH, coins: [{ asset: 'LTC.LTC', amount: '10618631000' }] }],
      out: [{ txID: OUT, coins: [{ asset: 'TRON.USDT-TR7N', amount: '449188211900' }] }]
    }
  })
  assert.equal(complete.current, 'complete')
  assert.equal(complete.percent, 100)
  assert.equal(complete.complete, true)
  assert.equal(complete.outbound?.hash, OUT)
  assert.equal(complete.inbound?.url, `https://blockchair.com/litecoin/transaction/${HASH}`)
  assert.ok(complete.steps.every(step => step.state === 'done'))

  const refunded = progressFromNode({
    node: {
      tx: { id: HASH, chain: 'BTC', coins: [{ asset: 'BTC.BTC', amount: '5000000' }] },
      planned_out_txs: [{ chain: 'BTC', refund: true, coin: { asset: 'BTC.BTC', amount: '4900000' } }],
      out_txs: [{ id: OUT, chain: 'BTC', coins: [{ asset: 'BTC.BTC', amount: '4900000' }], memo: `REFUND:${HASH}` }],
      stages: {
        inbound_observed: { completed: true },
        inbound_finalised: { completed: true },
        swap_finalised: { completed: true },
        outbound_signed: { completed: true }
      }
    },
    action: { type: 'refund', status: 'success' }
  })
  assert.equal(refunded.current, 'refunded')
  assert.equal(refunded.tone, 'refund')
  assert.equal(refunded.nextStep, 'rescue')
  assert.equal(refunded.steps.at(-1)?.id, 'refunded')
  assert.equal(refunded.steps.at(-1)?.state, 'failed')

  const failed = progressFromNode({
    node: { tx: { id: HASH, chain: 'ETH' }, stages: { inbound_observed: { completed: true } } },
    action: { type: 'swap', status: 'failed' }
  })
  assert.equal(failed.current, 'failed')
  assert.equal(failed.tone, 'fail')
  assert.equal(failed.nextStep, 'rescue')
})

test('confirmation counts are copied only when the node sent them', () => {
  assert.equal(confirmationsFromStages({ inbound_observed: { completed: true } }), undefined)
  assert.deepEqual(confirmationsFromStages({ inbound_confirmation_counted: { remaining_confirmation_seconds: 40 } }), { remainingSeconds: 40 })
  assert.deepEqual(
    confirmationsFromStages({
      inbound_observed: { final_count: 3, pre_confirmation_count: 1 },
      inbound_confirmation_counted: { completed: false }
    }),
    { current: 1, total: 3 }
  )
})

test('kyc.rip order statuses map onto the same progress steps', () => {
  assert.equal(progressFromPrivateStatus('WAITING'), 'awaiting')
  assert.equal(progressFromPrivateStatus('NEW'), 'awaiting')
  assert.equal(progressFromPrivateStatus('CONFIRMING'), 'confirming')
  assert.equal(progressFromPrivateStatus('DEPOSIT_RECEIVED'), 'confirming')
  assert.equal(progressFromPrivateStatus('EXCHANGING'), 'swapping')
  assert.equal(progressFromPrivateStatus('ANONYMIZING'), 'swapping')
  assert.equal(progressFromPrivateStatus('FINISHED'), 'complete')
  assert.equal(progressFromPrivateStatus('REFUNDED'), 'refunded')
  assert.equal(progressFromPrivateStatus('FAILED'), 'failed')
  assert.equal(progressFromPrivateStatus('EXPIRED'), 'expired')

  const sending = progressFromPrivateOrder({
    status: 'SENDING',
    fromTicker: 'btc',
    toTicker: 'xmr',
    fromAmount: '0.1',
    toAmount: '12.5',
    txIn: HASH,
    txOut: OUT
  })
  assert.equal(sending.current, 'payout')
  assert.equal(sending.via, 'private')
  assert.equal(sending.inbound?.hash, HASH)
  assert.equal(sending.outbound?.hash, OUT)
  assert.equal(sending.received?.estimated, true)

  const waiting = progressFromPrivateOrder({
    status: 'WAITING',
    fromTicker: 'SOL',
    toTicker: 'XMR',
    depositAmount: '1.25',
    depositAddress: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
    txIn: '1.25'
  })
  assert.equal(waiting.current, 'awaiting')
  assert.equal(waiting.inbound, undefined)

  const expired = progressFromPrivateOrder({ status: 'EXPIRED', fromTicker: 'BTC', toTicker: 'ETH' })
  assert.equal(expired.current, 'expired')
  assert.equal(expired.tone, 'fail')
  assert.equal(expired.nextStep, 'new_swap')
})

test('aggregator tracker phases and the local swap card use the same steps', () => {
  assert.equal(progressFromTracker({ status: 'pending', trackingStatus: 'inbound', hash: HASH, fromAsset: 'BTC.BTC', toAsset: 'ETH.ETH' })?.current, 'confirming')
  assert.equal(progressFromTracker({ status: 'swapping', trackingStatus: 'swap', hash: HASH, fromAsset: 'BTC.BTC' })?.current, 'swapping')
  assert.equal(progressFromTracker({ status: 'swapping', trackingStatus: 'outbound', hash: HASH, fromAsset: 'BTC.BTC' })?.current, 'payout')
  assert.equal(progressFromTracker({ status: 'completed', hash: HASH, fromAsset: 'BTC.BTC', toAsset: 'ETH.ETH' })?.current, 'complete')
  assert.equal(progressFromTracker({ status: 'refunded', hash: HASH, fromAsset: 'BTC.BTC' })?.current, 'refunded')
  assert.equal(progressFromCard({ status: 'not_started', fromTicker: 'BTC', toTicker: 'ETH' }).current, 'awaiting')
  assert.equal(progressFromCard({ status: 'pending', hash: HASH, fromTicker: 'BTC' }).current, 'confirming')
  assert.equal(progressFromCard({ status: 'swapping', hash: HASH }).current, 'swapping')
  assert.equal(progressFromCard({ status: 'completed', hash: HASH }).current, 'complete')
  const timed = progressFromCard({ status: 'pending', hash: HASH, estimatedTime: 300, elapsedSeconds: 40 })
  assert.equal(timed.etaSeconds, 260)
  const noEta = progressFromCard({ status: 'pending', hash: HASH })
  assert.equal(noEta.etaSeconds, undefined)
})

test('preview fixtures cover the screenshot states', () => {
  for (const state of ['awaiting', 'confirming', 'swapping', 'complete', 'refunded']) {
    const preview = previewProgress(state)
    assert.equal(preview?.current, state)
  }
  assert.equal(previewProgress('nope'), null)
})

test('production ignores preview fixtures so they cannot override a real lookup', () => {
  assert.equal(progressPreviewAllowed('production'), false)
  assert.equal(progressPreviewAllowed('preview'), true)
  assert.equal(progressPreviewAllowed('development'), true)
  assert.equal(progressPreviewAllowed(undefined), true)
  assert.equal(previewStateFromQuery('complete', 'production'), undefined)
  assert.equal(previewStateFromQuery('awaiting', 'production'), undefined)
  assert.equal(previewStateFromQuery('complete', 'preview'), 'complete')
  assert.equal(previewStateFromQuery('confirming', 'development'), 'confirming')
  assert.equal(previewStateFromQuery('nope', 'preview'), undefined)
  const index = readFileSync(new URL('../src/app/track/page.tsx', import.meta.url), 'utf8')
  const hash = readFileSync(new URL('../src/app/track/[hash]/page.tsx', import.meta.url), 'utf8')
  assert.match(index, /previewStateFromQuery/)
  assert.match(hash, /previewStateFromQuery/)
})
