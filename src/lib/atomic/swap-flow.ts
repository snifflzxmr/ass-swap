import type { AtomicCoin } from '@/lib/atomic/pairs'

export type SwapStepId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export type SwapStep = {
  id: SwapStepId
  message: string
  title: string
  detail: string
  wait?: ConfirmationWait
}

export type ConfirmationWait = {
  coin: AtomicCoin
  needed: number
  blockSeconds: number
  reason: string
}

export type ChainTiming = {
  coin: AtomicCoin
  confirmations: number
  blockSeconds: number
  note: string
}

// Honest settlement waits for the POC. Monero wallets typically need about
// 10 confirmations (~20 minutes) before a new output can be spent. BasicSwap
// Desktop's node default for releasing a lock is lower; a browser swap still
// waits for the deposit to become spendable.
export const CHAIN_TIMING: Record<AtomicCoin, ChainTiming> = {
  BTC: { coin: 'BTC', confirmations: 1, blockSeconds: 600, note: 'About 10 minutes per block. Congestion can stretch this to hours.' },
  LTC: { coin: 'LTC', confirmations: 1, blockSeconds: 150, note: 'About 2.5 minutes per block.' },
  XMR: { coin: 'XMR', confirmations: 10, blockSeconds: 120, note: 'About 10 confirmations, roughly 20 minutes, before a new output can be spent.' },
  ETH: { coin: 'ETH', confirmations: 4, blockSeconds: 12, note: 'A few Ethereum blocks, usually under a minute unless the chain is busy.' },
  USDT0: { coin: 'USDT0', confirmations: 4, blockSeconds: 12, note: 'USDT0 on Stable settles as a contract lock, then waits for chain confirmations.' },
  USDC: { coin: 'USDC', confirmations: 4, blockSeconds: 12, note: 'USDC on Arc settles as a contract lock, then waits for chain confirmations.' }
}

export function swapSteps(send: AtomicCoin, receive: AtomicCoin): SwapStep[] {
  const sendTiming = CHAIN_TIMING[send]
  const receiveTiming = CHAIN_TIMING[receive]
  const method =
    send === 'ETH' || receive === 'ETH' || send === 'USDT0' || receive === 'USDT0' || send === 'USDC' || receive === 'USDC'
      ? 'contract escrow on the EVM side, adaptor signatures on the Monero side'
      : 'adaptor signatures (OtVES)'

  return [
    {
      id: 1,
      message: 'OfferMessage',
      title: 'Offer is on the book',
      detail: `A maker posted this offer to the BasicSwap mesh. This POC reads that public book. It does not gossip on SMSG or Nostr.`
    },
    {
      id: 2,
      message: 'XmrBidMessage',
      title: 'You bid',
      detail: `A real client would sign a bid for the amount you chose and send it to the maker. This POC records the bid locally and does not contact a maker.`
    },
    {
      id: 3,
      message: 'XmrBidAcceptMessage',
      title: 'Maker accepts',
      detail: `The maker accepts, or an auto-accept strategy does. Both sides then have the material to start the ${method} swap.`
    },
    {
      id: 4,
      message: 'XmrBidLockTxSigsMessage',
      title: 'Lock signatures',
      detail: 'The taker produces adaptor signatures and presigned refund branches. If anyone walks away later, those refunds return the coins after the lock expires.'
    },
    {
      id: 5,
      message: 'XmrSplitTxMessage',
      title: `${receive} locked on chain`,
      detail: `The maker locks ${receive} on ${receiveTiming.coin === 'XMR' ? 'Monero' : 'its own chain'}. The coins sit in a lock only the agreed spend can open.`,
      wait: {
        coin: receive,
        needed: receiveTiming.confirmations,
        blockSeconds: receiveTiming.blockSeconds,
        reason: receiveTiming.note
      }
    },
    {
      id: 6,
      message: 'XmrBidLockSpendTxMessage',
      title: `${send} lock published`,
      detail: `The taker locks ${send} and later publishes the spend that reveals the adaptor secret. Publishing that spend is what lets the other side finish.`,
      wait: {
        coin: send,
        needed: sendTiming.confirmations,
        blockSeconds: sendTiming.blockSeconds,
        reason: sendTiming.note
      }
    },
    {
      id: 7,
      message: 'XmrBidLockReleaseMessage',
      title: `${receive} claimed`,
      detail: `The maker reads the revealed secret and claims the ${send} lock. You claim the ${receive} that was locked for you. Both claims are ordinary chain transactions.`
    },
    {
      id: 8,
      message: 'on-chain settlement',
      title: 'Settled on both chains',
      detail: `Either both sides confirm, or the timelocks refund. Nobody holds the coins in between. Expect tens of minutes, and longer when Bitcoin is congested.`,
      wait: {
        coin: receive,
        needed: receiveTiming.confirmations,
        blockSeconds: receiveTiming.blockSeconds,
        reason: `Final ${receive} confirmations before the received coins are spendable. ${receiveTiming.note}`
      }
    }
  ]
}

export function estimateSettlementMinutes(send: AtomicCoin, receive: AtomicCoin): { low: number; high: number } {
  const waits = [CHAIN_TIMING[send], CHAIN_TIMING[receive], CHAIN_TIMING[send], CHAIN_TIMING[receive]]
  const seconds = waits.reduce((sum, timing) => sum + timing.confirmations * timing.blockSeconds, 0)
  const low = Math.max(10, Math.round(seconds / 60))
  const high = send === 'BTC' || receive === 'BTC' ? Math.max(low + 40, 90) : Math.max(low + 20, 40)
  return { low, high }
}

export function formatWait(wait: ConfirmationWait): string {
  const minutes = Math.max(1, Math.round((wait.needed * wait.blockSeconds) / 60))
  return `${wait.needed} ${wait.coin} confirmation${wait.needed === 1 ? '' : 's'} · about ${minutes} min`
}
