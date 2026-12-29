// Maps THORChain, Maya, kyc.rip, and the local swap card onto one progress
// model. No network calls. Confirmation counts and ETAs are copied only when
// the backend sent them.

import { presentPrivateOrder, type PrivateCardStatus } from './kyc-rip-map'
import {
  explorerTxUrl,
  formatBaseAmount,
  parseAsset,
  type StatusLink,
  type SwapStatusView
} from './swap-status-model'

export type ProgressStepId = 'awaiting' | 'detected' | 'confirming' | 'swapping' | 'payout' | 'complete' | 'refunded' | 'failed' | 'expired'

export type ProgressStepState = 'done' | 'current' | 'waiting' | 'failed'

export type ProgressTone = 'active' | 'success' | 'refund' | 'fail'

export type ProgressVia = 'thor' | 'maya' | 'private'

export type ProgressStep = {
  id: ProgressStepId
  state: ProgressStepState
  detail?: string
}

export type ProgressConfirmations = {
  current?: number
  total?: number
  remainingSeconds?: number
}

export type ProgressAmount = {
  amount?: string
  ticker: string
  estimated?: boolean
}

export type SwapProgress = {
  found: boolean
  current: ProgressStepId
  percent: number
  tone: ProgressTone
  steps: ProgressStep[]
  confirmations?: ProgressConfirmations
  etaSeconds?: number
  sent?: ProgressAmount
  received?: ProgressAmount
  inbound?: StatusLink
  outbound?: StatusLink
  via?: ProgressVia
  nextStep?: 'rescue' | 'new_swap' | 'wait'
  complete: boolean
  refunded: boolean
  failed: boolean
  expired: boolean
}

type StageFlag = {
  completed?: boolean
  started?: boolean
  remaining_confirmation_seconds?: number
  pending?: boolean
  final_count?: number
  pre_confirmation_count?: number
  count?: number
  confirmed_count?: number
}

type Coin = { asset?: string; amount?: string }

export type NodeStatus = {
  tx?: { id?: string; chain?: string; from_address?: string; coins?: Coin[] }
  planned_out_txs?: { chain?: string; to_address?: string; coin?: Coin; refund?: boolean }[]
  out_txs?: { id?: string; chain?: string; to_address?: string; coins?: Coin[]; memo?: string }[]
  stages?: Record<string, StageFlag>
}

export type IndexedAction = {
  type?: string
  status?: string
  in?: { address?: string; txID?: string; coins?: Coin[] }[]
  out?: { address?: string; txID?: string; coins?: Coin[]; affiliate?: boolean }[]
}

const HAPPY: ProgressStepId[] = ['awaiting', 'detected', 'confirming', 'swapping', 'payout', 'complete']

const STEP_PERCENT: Record<ProgressStepId, number> = {
  awaiting: 8,
  detected: 22,
  confirming: 40,
  swapping: 62,
  payout: 82,
  complete: 100,
  refunded: 100,
  failed: 100,
  expired: 100
}

function realHash(hash: string | undefined): string | undefined {
  if (!hash) return undefined
  const bare = hash.replace(/^0x/i, '')
  if (!bare || /^0+$/.test(bare)) return undefined
  return hash
}

function linkFor(chain: string | undefined, hash: string | undefined): StatusLink | undefined {
  const id = realHash(hash)
  if (!id) return undefined
  const url = explorerTxUrl(chain, id) || (chain?.toUpperCase() === 'XMR' ? `https://xmrchain.net/tx/${id}` : undefined)
  return { hash: id, url }
}

function tickerOf(asset: string | undefined): string | undefined {
  return parseAsset(asset)?.ticker
}

function amountFromCoin(coin: Coin | undefined, estimated = false): ProgressAmount | undefined {
  const ticker = tickerOf(coin?.asset)
  if (!ticker) return undefined
  return { ticker, amount: formatBaseAmount(coin?.amount), estimated: estimated || undefined }
}

function flag(stages: Record<string, StageFlag> | undefined, key: string): StageFlag | undefined {
  const value = stages?.[key]
  return value && typeof value === 'object' ? value : undefined
}

function positiveInt(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined
  return Math.round(value)
}

export function confirmationsFromStages(stages: Record<string, StageFlag> | undefined): ProgressConfirmations | undefined {
  const observed = flag(stages, 'inbound_observed')
  const counted = flag(stages, 'inbound_confirmation_counted')
  const total = positiveInt(observed?.final_count)
  const current = positiveInt(observed?.pre_confirmation_count) ?? positiveInt(observed?.confirmed_count) ?? positiveInt(counted?.count) ?? positiveInt(counted?.confirmed_count)
  const remaining = typeof counted?.remaining_confirmation_seconds === 'number' && counted.remaining_confirmation_seconds > 0 ? Math.round(counted.remaining_confirmation_seconds) : undefined
  if (total == null && current == null && remaining == null) return undefined
  const out: ProgressConfirmations = {}
  if (current != null) out.current = current
  if (total != null && total > 0) out.total = total
  if (remaining != null) out.remainingSeconds = remaining
  return Object.keys(out).length ? out : undefined
}

function happySteps(current: ProgressStepId, detail?: string): ProgressStep[] {
  const end = current === 'refunded' || current === 'failed' || current === 'expired'
  const ids: ProgressStepId[] = end ? [...HAPPY.slice(0, 5), current] : HAPPY
  const currentIndex = ids.indexOf(current)
  return ids.map((id, index) => {
    let state: ProgressStepState = 'waiting'
    if (end && id === current) state = 'failed'
    else if (index < currentIndex || current === 'complete') state = 'done'
    else if (index === currentIndex) state = 'current'
    return { id, state, detail: id === current ? detail : undefined }
  })
}

function toneOf(current: ProgressStepId): ProgressTone {
  if (current === 'complete') return 'success'
  if (current === 'refunded') return 'refund'
  if (current === 'failed' || current === 'expired') return 'fail'
  return 'active'
}

function nextOf(current: ProgressStepId): SwapProgress['nextStep'] {
  if (current === 'refunded' || current === 'failed') return 'rescue'
  if (current === 'expired') return 'new_swap'
  if (current === 'complete') return undefined
  return 'wait'
}

function finish(partial: Omit<SwapProgress, 'percent' | 'tone' | 'steps' | 'complete' | 'refunded' | 'failed' | 'expired' | 'nextStep'> & { detail?: string }): SwapProgress {
  const current = partial.current
  return {
    ...partial,
    percent: STEP_PERCENT[current],
    tone: toneOf(current),
    steps: happySteps(current, partial.detail),
    nextStep: nextOf(current),
    complete: current === 'complete',
    refunded: current === 'refunded',
    failed: current === 'failed',
    expired: current === 'expired'
  }
}

function observed(stages: Record<string, StageFlag> | undefined, hasTx: boolean): boolean {
  const inbound = flag(stages, 'inbound_observed')
  return inbound?.completed === true || inbound?.started === true || hasTx
}

function confirmingNow(stages: Record<string, StageFlag> | undefined): boolean {
  const counted = flag(stages, 'inbound_confirmation_counted')
  if (!counted) return false
  return counted.completed === false || (counted.remaining_confirmation_seconds ?? 0) > 0
}

function confirmationDetail(confirmations: ProgressConfirmations | undefined): string | undefined {
  if (!confirmations) return undefined
  if (confirmations.current != null && confirmations.total != null) return `${confirmations.current}/${confirmations.total}`
  if (confirmations.remainingSeconds != null) return `${confirmations.remainingSeconds}s`
  if (confirmations.total != null) return `0/${confirmations.total}`
  return undefined
}

export function progressFromNode(input: {
  node?: NodeStatus | null
  action?: IndexedAction
  via?: ProgressVia
  etaSeconds?: number
}): SwapProgress {
  const node = input.node ?? undefined
  const stages = node?.stages
  const action = input.action
  const hasTx = !!node?.tx?.id || !!node?.tx?.from_address
  const seen = observed(stages, hasTx)
  const inboundFinal = flag(stages, 'inbound_finalised')?.completed === true
  const swapFinal = flag(stages, 'swap_finalised')?.completed === true || flag(stages, 'swap_status')?.pending === false
  const swapPending = flag(stages, 'swap_status')?.pending === true
  const outboundSigned = flag(stages, 'outbound_signed')?.completed === true
  const outboundDelayOpen = flag(stages, 'outbound_delay') !== undefined && flag(stages, 'outbound_delay')?.completed !== true
  const outboundOpen = (flag(stages, 'outbound_signed') !== undefined && !outboundSigned) || outboundDelayOpen
  const outs = node?.out_txs ?? []
  const planned = node?.planned_out_txs ?? []
  const refundMemo = outs.some(out => typeof out.memo === 'string' && out.memo.startsWith('REFUND'))
  const refundPlanned = planned.some(out => out.refund) || refundMemo || action?.type === 'refund'
  const payoutOut = outs.find(out => realHash(out.id) && !(typeof out.memo === 'string' && out.memo.startsWith('REFUND')))
  const refundOut = outs.find(out => realHash(out.id) && typeof out.memo === 'string' && out.memo.startsWith('REFUND'))
  const sentOut = refundPlanned ? refundOut ?? payoutOut : payoutOut
  const confirmations = confirmationsFromStages(stages)
  const inboundCoin = action?.in?.[0]?.coins?.[0] ?? node?.tx?.coins?.[0]
  const userOuts = (action?.out ?? []).filter(out => !out.affiliate)
  const indexedOut = [...userOuts].reverse().find(out => realHash(out.txID)) ?? [...userOuts].reverse().find(out => out.coins?.length)
  const plannedPayout = planned.find(out => !out.refund && out.coin) ?? planned.find(out => out.coin)
  const receivedCoin = indexedOut?.coins?.[0] ?? sentOut?.coins?.[0] ?? plannedPayout?.coin
  const inboundChain = node?.tx?.chain || parseAsset(inboundCoin?.asset)?.chain
  const outboundChain = sentOut?.chain || parseAsset(receivedCoin?.asset)?.chain
  const inbound = linkFor(inboundChain, action?.in?.[0]?.txID || node?.tx?.id)
  const outboundHash = indexedOut?.txID || sentOut?.id
  const outbound = outboundHash && outboundHash !== inbound?.hash ? linkFor(outboundChain, outboundHash) : undefined

  let current: ProgressStepId = 'awaiting'
  if (action?.status === 'failed') current = 'failed'
  else if (refundPlanned && (action?.status === 'success' || (swapFinal && !outboundOpen && !!sentOut))) current = 'refunded'
  else if (refundPlanned && seen) current = 'payout'
  else if ((action?.status === 'success' && !outboundOpen) || (!!sentOut && !refundPlanned) || (swapFinal && outboundSigned && !outboundOpen)) current = 'complete'
  else if (swapFinal || outboundOpen || outboundSigned) current = 'payout'
  else if (inboundFinal || swapPending || (seen && !confirmingNow(stages) && flag(stages, 'inbound_confirmation_counted')?.completed === true)) current = 'swapping'
  else if (confirmingNow(stages) || (seen && !inboundFinal)) current = seen && flag(stages, 'inbound_observed')?.completed !== true ? 'detected' : 'confirming'
  else if (seen) current = 'detected'

  if (current === 'detected' && confirmingNow(stages)) current = 'confirming'
  if (!seen && !hasTx && action?.status !== 'failed') current = 'awaiting'

  const detail = current === 'confirming' ? confirmationDetail(confirmations) : refundPlanned && current === 'payout' ? 'refund' : undefined
  const eta = current === 'confirming' && confirmations?.remainingSeconds ? confirmations.remainingSeconds : input.etaSeconds

  return finish({
    found: seen || !!action,
    current,
    confirmations: current === 'confirming' || current === 'detected' ? confirmations : confirmations?.total != null ? confirmations : undefined,
    etaSeconds: eta && eta > 0 ? eta : undefined,
    sent: amountFromCoin(inboundCoin),
    received: amountFromCoin(receivedCoin, current !== 'complete' && current !== 'refunded'),
    inbound,
    outbound,
    via: input.via,
    detail
  })
}

export function progressFromPrivateOrder(record: object | null | undefined, extra?: { etaSeconds?: number }): SwapProgress {
  const tracking = presentPrivateOrder(record)
  const fields = record && typeof record === 'object' ? (record as Record<string, unknown>) : {}
  const raw = typeof fields.status === 'string' ? fields.status.trim().toUpperCase().replace(/[\s-]+/g, '_') : ''
  const current = raw === 'SENDING' ? 'payout' : privateStep(tracking.status, tracking.depositSeen)
  const fromTicker = typeof fields.fromTicker === 'string' ? fields.fromTicker.toUpperCase() : undefined
  const toTicker = typeof fields.toTicker === 'string' ? fields.toTicker.toUpperCase() : undefined
  const fromAmount = typeof fields.fromAmount === 'string' || typeof fields.fromAmount === 'number' ? String(fields.fromAmount) : typeof fields.depositAmount === 'string' || typeof fields.depositAmount === 'number' ? String(fields.depositAmount) : undefined
  const toAmount = typeof fields.toAmount === 'string' || typeof fields.toAmount === 'number' ? String(fields.toAmount) : undefined
  const inbound = tracking.hash ? { hash: tracking.hash, url: explorerTxUrl(fromTicker, tracking.hash) } : undefined
  const outbound = tracking.outHash ? { hash: tracking.outHash, url: explorerTxUrl(toTicker, tracking.outHash) } : undefined
  const eta = extra?.etaSeconds ?? (typeof fields.etaSeconds === 'number' ? fields.etaSeconds : undefined)

  return finish({
    found: true,
    current,
    etaSeconds: eta && eta > 0 ? eta : undefined,
    sent: fromTicker ? { ticker: fromTicker, amount: fromAmount } : undefined,
    received: toTicker ? { ticker: toTicker, amount: toAmount, estimated: current !== 'complete' || undefined } : undefined,
    inbound,
    outbound,
    via: 'private'
  })
}

function privateStep(status: PrivateCardStatus, depositSeen: boolean): ProgressStepId {
  if (status === 'expired') return 'expired'
  if (status === 'failed') return 'failed'
  if (status === 'refunded') return 'refunded'
  if (status === 'completed') return 'complete'
  if (status === 'swapping') return 'swapping'
  if (status === 'pending' || depositSeen) return 'confirming'
  return 'awaiting'
}

export function progressFromPrivateStatus(status: unknown): ProgressStepId {
  return progressFromPrivateOrder({ status }).current
}

export function progressFromTracker(data: Record<string, unknown>, via?: ProgressVia): SwapProgress | null {
  const fromAsset = parseAsset(typeof data.fromAsset === 'string' ? data.fromAsset : undefined)
  const toAsset = parseAsset(typeof data.toAsset === 'string' ? data.toAsset : undefined)
  const hash = typeof data.hash === 'string' ? data.hash : undefined
  if (!fromAsset && !toAsset && !hash) return null

  const state = typeof data.status === 'string' ? data.status : ''
  const phase = typeof data.trackingStatus === 'string' ? data.trackingStatus : ''
  let current: ProgressStepId = 'awaiting'
  if (state === 'refunded' || phase === 'refunded' || phase === 'partially_refunded') current = 'refunded'
  else if (state === 'failed' || phase === 'dropped' || phase === 'reverted' || phase === 'retries_exceeded') current = 'failed'
  else if (state === 'expired') current = 'expired'
  else if (state === 'completed' || phase === 'completed') current = 'complete'
  else if (phase === 'outbound') current = 'payout'
  else if (state === 'swapping' || phase === 'swap' || phase === 'swapping') current = 'swapping'
  else if (phase === 'mempool' || phase === 'inbound' || state === 'pending' || state === 'confirming') current = hash || phase ? 'confirming' : 'awaiting'
  else if (state === 'not_started') current = 'awaiting'
  else if (hash) current = 'detected'

  const legs = Array.isArray(data.legs) ? data.legs : []
  const inbound = hash ? { hash, url: explorerTxUrl(fromAsset?.chain, hash) } : undefined
  const lastLeg = [...legs].reverse().find(leg => leg && typeof leg === 'object' && typeof (leg as { hash?: unknown }).hash === 'string') as { hash?: string } | undefined
  const outbound = lastLeg?.hash && lastLeg.hash !== hash ? { hash: lastLeg.hash, url: explorerTxUrl(toAsset?.chain, lastLeg.hash) } : undefined

  return finish({
    found: true,
    current,
    sent: fromAsset ? { ticker: fromAsset.ticker, amount: typeof data.fromAmount === 'string' ? data.fromAmount : undefined } : undefined,
    received: toAsset
      ? { ticker: toAsset.ticker, amount: typeof data.toAmount === 'string' ? data.toAmount : undefined, estimated: current !== 'complete' || undefined }
      : undefined,
    inbound,
    outbound,
    via: via ?? (data.provider === 'KYCRIP' ? 'private' : undefined)
  })
}

export function progressFromCard(input: {
  status: string
  hash?: string
  fromTicker?: string
  toTicker?: string
  fromAmount?: string
  toAmount?: string
  via?: ProgressVia
  estimatedTime?: number
  elapsedSeconds?: number
}): SwapProgress {
  let current: ProgressStepId = 'awaiting'
  if (input.status === 'expired') current = 'expired'
  else if (input.status === 'failed') current = 'failed'
  else if (input.status === 'refunded') current = 'refunded'
  else if (input.status === 'completed') current = 'complete'
  else if (input.status === 'swapping') current = 'swapping'
  else if (input.status === 'pending' || input.status === 'confirming') current = input.hash ? 'confirming' : 'detected'
  else if (input.hash) current = 'detected'

  let etaSeconds: number | undefined
  if (typeof input.estimatedTime === 'number' && input.estimatedTime > 0 && typeof input.elapsedSeconds === 'number') {
    const left = Math.round(input.estimatedTime - input.elapsedSeconds)
    if (left > 0) etaSeconds = left
  } else if (typeof input.estimatedTime === 'number' && input.estimatedTime > 0 && input.elapsedSeconds == null) {
    etaSeconds = Math.round(input.estimatedTime)
  }

  return finish({
    found: true,
    current,
    etaSeconds,
    sent: input.fromTicker ? { ticker: input.fromTicker, amount: input.fromAmount } : undefined,
    received: input.toTicker ? { ticker: input.toTicker, amount: input.toAmount, estimated: current !== 'complete' || undefined } : undefined,
    inbound: input.hash ? { hash: input.hash } : undefined,
    via: input.via
  })
}

export function progressFromStatusView(view: SwapStatusView): SwapProgress {
  let current: ProgressStepId = 'awaiting'
  if (view.status === 'failed') current = view.detail === 'failed' && view.detail ? 'failed' : 'failed'
  else if (view.status === 'refunded' || view.detail === 'refunded') current = 'refunded'
  else if (view.status === 'completed') current = 'complete'
  else if (view.detail === 'outbound' || view.detail === 'refunding') current = 'payout'
  else if (view.detail === 'confirming' || view.status === 'confirming') current = 'confirming'
  else if (view.detail === 'awaiting') current = 'awaiting'
  else if (view.detail === 'pending') current = view.inbound ? 'swapping' : 'awaiting'

  if (view.status === 'failed') current = 'failed'

  return finish({
    found: true,
    current,
    sent: view.sent.ticker !== '—' ? { ticker: view.sent.ticker, amount: view.sent.amount } : undefined,
    received: view.received.ticker !== '—' ? { ticker: view.received.ticker, amount: view.received.amount, estimated: view.received.estimated } : undefined,
    inbound: view.inbound,
    outbound: view.outbound,
    via: view.via === 'maya' ? 'maya' : view.via === 'private' ? 'private' : 'thor'
  })
}

// Fixture bars are for preview and local screenshots. Production ignores the
// query so a shared tx or order link cannot be dressed up as complete.
export function progressPreviewAllowed(vercelEnv = process.env.VERCEL_ENV): boolean {
  return vercelEnv !== 'production'
}

export function previewStateFromQuery(preview: string | undefined, vercelEnv = process.env.VERCEL_ENV): string | undefined {
  if (!progressPreviewAllowed(vercelEnv)) return undefined
  if (!preview || !PREVIEW_STATES[preview]) return undefined
  return preview
}

const PREVIEW_STATES: Record<string, ProgressStepId> = {
  awaiting: 'awaiting',
  detected: 'detected',
  confirming: 'confirming',
  swapping: 'swapping',
  payout: 'payout',
  complete: 'complete',
  refunded: 'refunded',
  failed: 'failed',
  expired: 'expired'
}

export function previewProgress(state: string): SwapProgress | null {
  const current = PREVIEW_STATES[state]
  if (!current) return null
  const confirmations = current === 'confirming' ? { current: 1, total: 2, remainingSeconds: 90 } : undefined
  return finish({
    found: true,
    current,
    confirmations,
    etaSeconds: current === 'confirming' ? 90 : current === 'swapping' ? 180 : undefined,
    sent: { ticker: 'BTC', amount: '0.05' },
    received: { ticker: 'ETH', amount: current === 'complete' ? '1.42' : '1.45', estimated: current !== 'complete' || undefined },
    inbound: current === 'awaiting' ? undefined : { hash: 'A'.repeat(64), url: explorerTxUrl('BTC', 'A'.repeat(64)) },
    outbound: current === 'complete' || current === 'refunded' ? { hash: 'B'.repeat(64), url: explorerTxUrl('ETH', 'B'.repeat(64)) } : undefined,
    via: 'thor',
    detail: current === 'confirming' ? '1/2' : current === 'refunded' ? undefined : undefined
  })
}

export const PREVIEW_PROGRESS_STATES = Object.keys(PREVIEW_STATES)
