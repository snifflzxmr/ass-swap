'use client'

import { useState } from 'react'
import { SwapProgressPanel } from '@/components/swap/swap-progress'
import { useVisiblePoll } from '@/hooks/use-visible-poll'
import { progressFromPrivateOrder, progressFromStatusView, type SwapProgress } from '@/lib/swap-progress'
import type { SwapStatusView } from '@/lib/swap-status-model'

export function StatusLive({
  hash,
  network,
  secret,
  initial
}: {
  hash: string
  network?: string
  secret?: string
  initial: SwapStatusView
}) {
  const [progress, setProgress] = useState(() => progressFromStatusView(initial))
  const [startedAt] = useState(() => Date.now())
  const terminal = progress.complete || progress.refunded || progress.failed || progress.expired
  const privateOrder = network === 'private' || initial.via === 'private'

  useVisiblePoll(
    () => {
      if (privateOrder) {
        void fetch('/api/private/status', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: hash, secret })
        })
          .then(res => (res.ok ? res.json() : null))
          .then(body => {
            if (!body || typeof body !== 'object') return
            setProgress(
              progressFromPrivateOrder({
                status: body.rawStatus || body.status,
                fromTicker: body.fromTicker || initial.sent.ticker,
                toTicker: body.toTicker || initial.received.ticker,
                fromAmount: body.fromAmount || initial.sent.amount,
                toAmount: body.toAmount || initial.received.amount,
                txIn: body.hash,
                txOut: body.outHash,
                etaSeconds: body.etaSeconds
              })
            )
          })
          .catch(() => undefined)
        return
      }
      void fetch(`/api/track/${encodeURIComponent(hash)}`)
        .then(res => (res.ok ? res.json() : null))
        .then(body => {
          if (body?.progress) setProgress(body.progress as SwapProgress)
        })
        .catch(() => undefined)
    },
    terminal ? 30_000 : privateOrder ? 15_000 : 8_000,
    !terminal
  )

  return <SwapProgressPanel progress={progress} startedAt={startedAt} />
}
