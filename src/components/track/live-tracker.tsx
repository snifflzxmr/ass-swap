'use client'

import { FormEvent, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { DownloadReceipt } from '@/components/swap/download-receipt'
import { SwapProgressPanel } from '@/components/swap/swap-progress'
import type { TrackSnapshot } from '@/lib/track-stages'
import { previewProgress, type SwapProgress } from '@/lib/swap-progress'
import { useSiteHost } from '@/components/site-host'
import { siteHref } from '@/lib/site-hosts'
import { useVisiblePoll } from '@/hooks/use-visible-poll'
import { normalizeLookupInput } from '@/lib/swap-status-model'
import { PasteButton } from '@/components/paste-button'

type TrackPayload = TrackSnapshot & { progress?: SwapProgress }

export function LiveTracker({ hash, preview }: { hash?: string; preview?: string }) {
  const router = useRouter()
  const host = useSiteHost()
  const searchParams = useSearchParams()
  const [draft, setDraft] = useState(hash ?? '')
  const [secret, setSecret] = useState(searchParams.get('secret') ?? '')
  const [fragment, setFragment] = useState('')
  const [snap, setSnap] = useState<TrackPayload | null>(null)
  const [down, setDown] = useState(false)
  const [startedAt] = useState(() => Date.now())
  const previewState = preview ? previewProgress(preview) : null
  const active = hash || fragment
  const lookup = active ? normalizeLookupInput(active) : { kind: 'invalid' as const }
  const terminal = !!snap?.progress && (snap.progress.complete || snap.progress.refunded || snap.progress.failed || snap.progress.expired)

  useEffect(() => {
    if (hash) return
    const raw = decodeURIComponent(window.location.hash.replace(/^#/, '')).trim()
    if (normalizeLookupInput(raw).kind !== 'invalid') {
      setFragment(raw)
      setDraft(raw)
    }
  }, [hash])

  useVisiblePoll(
    () => {
      if (!active || previewState) return
      const query = lookup.kind === 'order' && secret.trim() ? `?secret=${encodeURIComponent(secret.trim())}` : ''
      void fetch(`/api/track/${encodeURIComponent(active)}${query}`)
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (!data) return
          setSnap(data as TrackPayload)
          setDown(false)
        })
        .catch(() => setDown(true))
    },
    terminal ? 30_000 : 8_000,
    !!active && !previewState
  )

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next = draft.trim()
    if (!next) return
    const parsed = normalizeLookupInput(next)
    const params = new URLSearchParams()
    if (parsed.kind === 'order' && secret.trim()) params.set('secret', secret.trim())
    const query = params.size ? `?${params}` : ''
    router.push(siteHref(`/track/${encodeURIComponent(next)}${query}`, host))
  }

  if (previewState) {
    return <SwapProgressPanel progress={previewState} startedAt={startedAt - 95_000} preview />
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="bg-modal space-y-3 rounded-2xl border p-4">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="track-hash" className="text-txt-high-contrast text-sm font-medium">
            Transaction hash or private order id
          </label>
          <PasteButton onPaste={setDraft} />
        </div>
        <input
          id="track-hash"
          value={draft}
          maxLength={80}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="64 character hash or order id"
          onChange={event => setDraft(event.target.value)}
          className="text-txt-high-contrast bg-body min-h-11 w-full rounded-xl border p-3 text-sm outline-none"
        />
        {draft.trim() && normalizeLookupInput(draft).kind === 'invalid' && (
          <p role="alert" className="text-lucian text-sm">
            That does not look like a transaction hash or order id. Paste the hash from your wallet or the explorer link.
          </p>
        )}
        {normalizeLookupInput(draft).kind === 'order' && (
          <>
            <label htmlFor="track-secret" className="text-txt-high-contrast block text-sm font-medium">
              Tracking secret
            </label>
            <input
              id="track-secret"
              value={secret}
              maxLength={200}
              autoComplete="off"
              spellCheck={false}
              placeholder="From the private swap, if you have it"
              onChange={event => setSecret(event.target.value)}
              className="text-txt-high-contrast bg-body w-full rounded-xl border p-3 text-sm outline-none"
            />
          </>
        )}
        <button type="submit" className="bg-green-default text-txt-green-default min-h-11 rounded-full px-4 py-2 text-sm font-semibold" disabled={!draft.trim() || normalizeLookupInput(draft).kind === 'invalid'}>
          Track
        </button>
      </form>

      {active && !snap && !down && <p className="text-txt-med-contrast text-sm">Checking this swap…</p>}
      {active && down && <p className="text-txt-med-contrast text-sm">The status feed did not answer. This page will try again.</p>}
      {active && snap && !snap.found && !snap.progress?.found && <p className="text-txt-med-contrast text-sm">Not observed yet. The page keeps checking.</p>}
      {active && (
        <p className="text-sm">
          <a className="text-green-contrast underline underline-offset-2" href={siteHref(`/rescue#${encodeURIComponent(active)}`, host)}>
            Diagnose a stuck swap
          </a>
        </p>
      )}
      {snap?.progress && <SwapProgressPanel progress={snap.progress} startedAt={startedAt} />}
      {snap?.complete && snap.progress && (
        <DownloadReceipt
          input={{
            fromAsset: snap.progress.sent?.ticker || snap.sent?.asset || '',
            fromAmount: snap.progress.sent?.amount || snap.sent?.amount || '',
            toAsset: snap.progress.received?.ticker || snap.received?.asset || '',
            toAmount: snap.progress.received?.amount || snap.received?.amount || '',
            inbound: snap.progress.inbound?.hash || snap.inbound?.hash,
            inboundUrl: snap.progress.inbound?.url || snap.inbound?.href,
            outbound: snap.progress.outbound?.hash || snap.outbound?.hash,
            outboundUrl: snap.progress.outbound?.url || snap.outbound?.href,
            route: snap.progress.via === 'maya' ? 'Maya' : snap.progress.via === 'private' ? 'Private' : 'THORChain',
            when: ''
          }}
        />
      )}
    </div>
  )
}
