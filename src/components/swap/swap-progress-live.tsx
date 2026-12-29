'use client'

import { useState } from 'react'
import { useVisiblePoll } from '@/hooks/use-visible-poll'
import { SwapProgressPanel } from '@/components/swap/swap-progress'
import { progressFromCard, progressFromPrivateOrder, type SwapProgress } from '@/lib/swap-progress'
import { isPrivateProvider } from '@/lib/private-provider'
import { useTransaction } from '@/store/transaction-store'
import { useSyncTransactions } from '@/hooks/use-sync-transactions'

function richer(base: SwapProgress, next: SwapProgress | null): SwapProgress {
  if (!next?.found) return base
  if (next.complete || next.refunded || next.failed || next.expired) return next
  const rank = (progress: SwapProgress) => progress.steps.findIndex(step => step.state === 'current' || step.state === 'failed')
  return rank(next) >= rank(base) ? next : base
}

export function SwapProgressLive({
  txUid,
  startedAt,
  compact
}: {
  txUid?: string
  startedAt?: number
  compact?: boolean
}) {
  useSyncTransactions()
  const tx = useTransaction(txUid)
  const [remote, setRemote] = useState<SwapProgress | null>(null)

  const hash = tx?.hash
  const privateOrder = tx && tx.kind !== 'send' && isPrivateProvider(tx.provider)
  const terminal = !!tx && (tx.status === 'completed' || tx.status === 'failed' || tx.status === 'expired' || tx.status === 'refunded')

  useVisiblePoll(
    () => {
      if (!tx) return
      if (privateOrder && tx.providerSwapId) {
        void fetch('/api/private/status', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: tx.providerSwapId, engine: tx.providerEngine, secret: tx.providerSwapSecret })
        })
          .then(res => (res.ok ? res.json() : null))
          .then(body => {
            if (!body || typeof body !== 'object') return
            setRemote(
              progressFromPrivateOrder({
                status: body.rawStatus || body.status,
                fromTicker: tx.assetFrom.ticker,
                toTicker: tx.assetTo.ticker,
                fromAmount: body.fromAmount || tx.amountFrom,
                toAmount: body.toAmount || tx.amountTo,
                txIn: body.hash,
                txOut: body.outHash,
                etaSeconds: body.etaSeconds
              })
            )
          })
          .catch(() => undefined)
        return
      }
      if (!hash) return
      void fetch(`/api/track/${encodeURIComponent(hash)}`)
        .then(res => (res.ok ? res.json() : null))
        .then(body => {
          if (body?.progress) setRemote(body.progress as SwapProgress)
        })
        .catch(() => undefined)
    },
    privateOrder ? 15_000 : 8_000,
    !!tx && !terminal
  )

  if (!tx) return null
  const local = progressFromCard({
    status: tx.status,
    hash: tx.hash,
    fromTicker: tx.assetFrom.ticker,
    toTicker: tx.assetTo.ticker,
    fromAmount: tx.amountFrom,
    toAmount: tx.amountTo,
    via: privateOrder ? 'private' : undefined,
    estimatedTime: tx.estimatedTime,
    elapsedSeconds: startedAt || tx.timestamp ? Math.floor((Date.now() - new Date(tx.timestamp).getTime()) / 1000) : undefined
  })
  const progress = richer(local, remote)
  return <SwapProgressPanel progress={progress} startedAt={startedAt ?? new Date(tx.timestamp).getTime()} compact={compact} />
}
