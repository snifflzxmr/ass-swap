'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { CannabisLeaf } from '@/components/cannabis-leaf'
import { GenericButton } from '@/components/generic-button'
import {
  fallbackSnapshot,
  fetchPublicOrderBook,
  formatAmount,
  formatRate,
  offersForTaker,
  swapMethodLabel,
  timeLeftLabel,
  truncateMaker,
  type BookOffer,
  type OrderBookSnapshot
} from '@/lib/atomic/orderbook'
import { ATOMIC_PAIRS, COIN_LABEL, COIN_NETWORK, type AtomicCoin } from '@/lib/atomic/pairs'
import { CHAIN_TIMING, estimateSettlementMinutes, formatWait, swapSteps, type SwapStep } from '@/lib/atomic/swap-flow'

type Mode = 'take' | 'make'
type Phase = 'browse' | 'review' | 'progress' | 'done'

type Ticket = {
  offer: BookOffer
  sendAmount: number
  receiveAmount: number
  receiveAddress: string
  refundAddress: string
}

function clampAmount(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

function parseAmount(raw: string): number {
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : 0
}

export function AtomicPoc() {
  const [pairIndex, setPairIndex] = useState(0)
  const pair = ATOMIC_PAIRS[pairIndex] ?? ATOMIC_PAIRS[0]
  const [mode, setMode] = useState<Mode>('take')
  const [book, setBook] = useState<OrderBookSnapshot>(() => fallbackSnapshot())
  const [bookStatus, setBookStatus] = useState<'loading' | 'live' | 'fallback'>('loading')
  const [localOffers, setLocalOffers] = useState<BookOffer[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('browse')
  const [receiveWanted, setReceiveWanted] = useState('')
  const [receiveAddress, setReceiveAddress] = useState('')
  const [refundAddress, setRefundAddress] = useState('')
  const [ticket, setTicket] = useState<Ticket | null>(null)
  const [stepIndex, setStepIndex] = useState(0)
  const [confirmations, setConfirmations] = useState(0)
  const [makeSendAmount, setMakeSendAmount] = useState('')
  const [makeReceiveAmount, setMakeReceiveAmount] = useState('')
  const [makeMin, setMakeMin] = useState('')
  const [formError, setFormError] = useState('')
  // Start from the snapshot timestamp so server HTML and the first client
  // paint agree. After mount, tick against the real clock.
  const [now, setNow] = useState(() => fallbackSnapshot().timestamp)
  const ticketRef = useRef<HTMLElement | null>(null)
  const progressRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchPublicOrderBook(controller.signal)
      .then(snapshot => {
        setBook(snapshot)
        setBookStatus('live')
      })
      .catch(() => {
        setBook(fallbackSnapshot())
        setBookStatus('fallback')
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    setNow(Math.floor(Date.now() / 1000))
    const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  const offers = useMemo(() => {
    const combined = [...localOffers, ...book.offers]
    return offersForTaker(combined, pair.send, pair.receive)
  }, [book.offers, localOffers, pair.receive, pair.send])

  const selected = offers.find(offer => offer.id === selectedId) ?? null
  const steps = ticket ? swapSteps(pair.send, pair.receive) : swapSteps(pair.send, pair.receive)
  const currentStep = steps[stepIndex] ?? steps[0]
  const estimate = estimateSettlementMinutes(pair.send, pair.receive)

  useEffect(() => {
    setSelectedId(null)
    setPhase('browse')
    setTicket(null)
    setStepIndex(0)
    setConfirmations(0)
    setFormError('')
  }, [pairIndex, mode])

  useEffect(() => {
    if (phase !== 'progress' || !currentStep) return
    const wait = currentStep.wait
    if (wait && confirmations < wait.needed) {
      const timer = window.setTimeout(() => setConfirmations(count => count + 1), 380)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => {
      if (stepIndex >= steps.length - 1) {
        setPhase('done')
        return
      }
      setStepIndex(index => index + 1)
      setConfirmations(0)
    }, 900)
    return () => window.clearTimeout(timer)
  }, [confirmations, currentStep, phase, stepIndex, steps.length])

  function openOffer(offer: BookOffer) {
    setSelectedId(offer.id)
    setReceiveWanted(String(offer.amountFrom))
    setFormError('')
    setPhase('review')
    window.requestAnimationFrame(() => ticketRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  function reviewBid() {
    if (!selected) return
    const wanted = clampAmount(parseAmount(receiveWanted), selected.partialFills ? selected.minBid : selected.amountFrom, selected.amountFrom)
    const sendAmount = wanted * (selected.amountTo / selected.amountFrom)
    if (!receiveAddress.trim() || !refundAddress.trim()) {
      setFormError('Enter a receive address and a refund address. They stay in this browser.')
      return
    }
    setTicket({
      offer: selected,
      sendAmount,
      receiveAmount: wanted,
      receiveAddress: receiveAddress.trim(),
      refundAddress: refundAddress.trim()
    })
    setFormError('')
  }

  function startSimulatedSwap() {
    if (!ticket) return
    setPhase('progress')
    setStepIndex(0)
    setConfirmations(0)
    window.requestAnimationFrame(() => progressRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  function postLocalOffer() {
    const amountFrom = parseAmount(makeSendAmount)
    const amountTo = parseAmount(makeReceiveAmount)
    const minBid = parseAmount(makeMin) || amountFrom
    if (amountFrom <= 0 || amountTo <= 0) {
      setFormError('Enter both amounts to post a local offer.')
      return
    }
    const offer: BookOffer = {
      id: `local-${Date.now()}`,
      makerSends: pair.send,
      makerWants: pair.receive,
      amountFrom,
      amountTo,
      minBid: Math.min(minBid, amountFrom),
      rate: amountTo / amountFrom,
      maker: 'this-browser',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      postedAt: Math.floor(Date.now() / 1000),
      swapType: pair.send === 'ETH' || pair.receive === 'ETH' || pair.send === 'USDT0' || pair.receive === 'USDT0' || pair.send === 'USDC' || pair.receive === 'USDC' ? 7 : 5,
      autoAccept: false,
      partialFills: true,
      networks: ['local-poc'],
      local: true
    }
    setLocalOffers(current => [offer, ...current])
    setMakeSendAmount('')
    setMakeReceiveAmount('')
    setMakeMin('')
    setFormError('')
    const reverse = ATOMIC_PAIRS.findIndex(item => item.send === pair.receive && item.receive === pair.send)
    if (reverse >= 0) setPairIndex(reverse)
    setMode('take')
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-8 pb-28">
      <section className="bg-card rounded-2xl border p-4 sm:p-5">
        <p className="text-txt-high-contrast text-sm font-semibold">Exploratory proof of concept</p>
        <p className="text-txt-med-contrast mt-2 text-sm leading-relaxed">
          This page shows how a Leprechaun-branded BasicSwap desk could feel. The order book is the public BasicSwap markets snapshot. Taking an
          offer, posting an offer, and the eight settlement steps are simulated in this browser. No coins move, no keys are created, and this site
          does not custody funds.
        </p>
      </section>

      <header className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <CannabisLeaf className="size-10" />
            <h1 className="text-txt-high-contrast text-3xl font-bold tracking-tight sm:text-4xl">Atomic swaps</h1>
          </div>
          <p className="text-txt-med-contrast mt-3 max-w-2xl text-sm leading-relaxed">
            Trustless {COIN_LABEL[pair.send]} ↔ {COIN_LABEL[pair.receive]} with BasicSwap. You trade with another person. Both chains settle the
            swap. No account. No KYC. Your keys.
          </p>
        </div>
        <p className="text-txt-med-contrast text-xs sm:text-right">
          Book:{' '}
          {bookStatus === 'loading' ? 'loading live offers…' : bookStatus === 'live' ? `live · ${book.updatedAt}` : `cached snapshot · ${book.updatedAt}`}
        </p>
      </header>

      <div className="mt-6 flex flex-wrap gap-2">
        {ATOMIC_PAIRS.map((item, index) => (
          <button
            key={item.label}
            type="button"
            onClick={() => setPairIndex(index)}
            className={`rounded-full border px-3 py-2 text-sm ${
              index === pairIndex ? 'bg-green-default text-txt-green-default border-transparent' : 'bg-card text-txt-high-contrast'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setMode('take')}
          className={`rounded-full px-4 py-2 text-sm ${mode === 'take' ? 'bg-green-default text-txt-green-default' : 'bg-card border'}`}
        >
          Take an offer
        </button>
        <button
          type="button"
          onClick={() => setMode('make')}
          className={`rounded-full px-4 py-2 text-sm ${mode === 'make' ? 'bg-green-default text-txt-green-default' : 'bg-card border'}`}
        >
          Post an offer
        </button>
      </div>

      {phase === 'browse' || phase === 'review' ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
          <section className="bg-card overflow-hidden rounded-2xl border">
            <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
              <h2 className="text-txt-high-contrast text-lg font-semibold">{mode === 'take' ? 'Public order book' : 'Post an offer'}</h2>
              <p className="text-txt-med-contrast text-xs">
                {mode === 'take' ? `You send ${pair.send} · you receive ${pair.receive}` : `You offer ${pair.send} · you want ${pair.receive}`}
              </p>
            </div>
            {mode === 'take' ? (
              <OfferTable offers={offers} selectedId={selectedId} onTake={openOffer} send={pair.send} receive={pair.receive} now={now} />
            ) : (
              <MakeOfferForm
                send={pair.send}
                receive={pair.receive}
                sendAmount={makeSendAmount}
                receiveAmount={makeReceiveAmount}
                minBid={makeMin}
                error={formError}
                onSendAmount={setMakeSendAmount}
                onReceiveAmount={setMakeReceiveAmount}
                onMinBid={setMakeMin}
                onSubmit={postLocalOffer}
              />
            )}
          </section>

          <aside ref={ticketRef} className="bg-card scroll-mt-28 rounded-2xl border p-4 sm:p-5">
            <h2 className="text-txt-high-contrast text-lg font-semibold">Swap ticket</h2>
            {phase === 'review' && selected ? (
              <ReviewTicket
                offer={selected}
                send={pair.send}
                receive={pair.receive}
                receiveWanted={receiveWanted}
                receiveAddress={receiveAddress}
                refundAddress={refundAddress}
                error={formError}
                ticket={ticket}
                onReceiveWanted={setReceiveWanted}
                onReceiveAddress={setReceiveAddress}
                onRefundAddress={setRefundAddress}
                onReview={reviewBid}
                onStart={startSimulatedSwap}
              />
            ) : mode === 'make' ? (
              <div className="text-txt-med-contrast mt-3 space-y-3 text-sm leading-relaxed">
                <p>
                  Posting here adds a local offer to this tab. A production maker would gossip it on BasicSwap and wait for a bid. Nothing is locked
                  until a bid is accepted.
                </p>
                <p>
                  After you post, the book flips to the other side of the pair so a taker sending {pair.receive} can see the offer.
                </p>
              </div>
            ) : (
              <div className="text-txt-med-contrast mt-3 space-y-3 text-sm leading-relaxed">
                <p>Pick an offer from the book. Partial fills are allowed down to the maker&apos;s minimum.</p>
                <p>
                  A real swap then waits on both chains. This pair usually takes about {estimate.low}–{estimate.high} minutes, longer if Bitcoin is
                  congested.
                </p>
                <TimingList send={pair.send} receive={pair.receive} />
              </div>
            )}
          </aside>
        </div>
      ) : null}

      {phase === 'progress' || phase === 'done' ? (
        <div ref={progressRef} className="scroll-mt-28">
        <ProgressPanel
          steps={steps}
          stepIndex={phase === 'done' ? steps.length - 1 : stepIndex}
          confirmations={confirmations}
          done={phase === 'done'}
          ticket={ticket}
          send={pair.send}
          receive={pair.receive}
          onReset={() => {
            setPhase('browse')
            setTicket(null)
            setSelectedId(null)
            setStepIndex(0)
            setConfirmations(0)
          }}
        />
        </div>
      ) : null}

      <ProductionNotes />
    </div>
  )
}

function OfferTable({
  offers,
  selectedId,
  onTake,
  send,
  receive,
  now
}: {
  offers: BookOffer[]
  selectedId: string | null
  onTake: (offer: BookOffer) => void
  send: AtomicCoin
  receive: AtomicCoin
  now: number
}) {
  if (offers.length === 0) {
    return <p className="text-txt-med-contrast px-4 py-8 text-sm">No live offers on this side of the book right now. Post one, or pick another pair.</p>
  }

  return (
    <>
      <ul className="divide-y md:hidden">
        {offers.map(offer => (
          <li key={offer.id} className={`space-y-2 px-4 py-3 ${selectedId === offer.id ? 'bg-green-default/10' : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-txt-high-contrast text-sm font-medium">
                  {formatAmount(offer.amountTo, send)} {send} → {formatAmount(offer.amountFrom, receive)} {receive}
                </p>
                <p className="text-txt-med-contrast mt-1 text-xs">{formatRate(offer)}</p>
                <p className="text-txt-med-contrast mt-1 text-xs">
                  {offer.local ? 'you' : truncateMaker(offer.maker)} · {offer.local ? '1h' : timeLeftLabel(offer.expiresAt, now)} ·{' '}
                  {swapMethodLabel(offer.swapType)}
                </p>
              </div>
              <GenericButton colorType="3" size="small" onClick={() => onTake(offer)}>
                Take
              </GenericButton>
            </div>
          </li>
        ))}
      </ul>
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="text-txt-med-contrast text-xs uppercase">
          <tr>
            <th className="px-4 py-3 font-medium">You send</th>
            <th className="px-4 py-3 font-medium">You receive</th>
            <th className="px-4 py-3 font-medium">Rate</th>
            <th className="px-4 py-3 font-medium">Maker</th>
            <th className="px-4 py-3 font-medium">Left</th>
            <th className="px-4 py-3 font-medium" />
          </tr>
        </thead>
        <tbody>
          {offers.map(offer => (
            <tr key={offer.id} className={`border-t ${selectedId === offer.id ? 'bg-green-default/10' : ''}`}>
              <td className="text-txt-high-contrast px-4 py-3">
                {formatAmount(offer.amountTo, send)} {send}
              </td>
              <td className="text-txt-high-contrast px-4 py-3">
                {formatAmount(offer.amountFrom, receive)} {receive}
              </td>
              <td className="text-txt-med-contrast px-4 py-3">
                {formatRate(offer)}
                <span className="mt-1 block text-xs">
                  {swapMethodLabel(offer.swapType)}
                  {offer.autoAccept ? ' · auto-accept' : ''}
                  {offer.partialFills ? ' · partial fills' : ''}
                  {offer.local ? ' · local POC offer' : ''}
                </span>
              </td>
              <td className="text-txt-med-contrast px-4 py-3 font-mono text-xs">{offer.local ? 'you' : truncateMaker(offer.maker)}</td>
              <td className="text-txt-med-contrast px-4 py-3">{offer.local ? '1h' : timeLeftLabel(offer.expiresAt, now)}</td>
              <td className="px-4 py-3 text-right">
                <GenericButton colorType="3" size="small" onClick={() => onTake(offer)}>
                  Take
                </GenericButton>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  )
}

function ReviewTicket({
  offer,
  send,
  receive,
  receiveWanted,
  receiveAddress,
  refundAddress,
  error,
  ticket,
  onReceiveWanted,
  onReceiveAddress,
  onRefundAddress,
  onReview,
  onStart
}: {
  offer: BookOffer
  send: AtomicCoin
  receive: AtomicCoin
  receiveWanted: string
  receiveAddress: string
  refundAddress: string
  error: string
  ticket: Ticket | null
  onReceiveWanted: (value: string) => void
  onReceiveAddress: (value: string) => void
  onRefundAddress: (value: string) => void
  onReview: () => void
  onStart: () => void
}) {
  const wanted = clampAmount(parseAmount(receiveWanted), offer.partialFills ? offer.minBid : offer.amountFrom, offer.amountFrom)
  const sendAmount = wanted * (offer.amountTo / offer.amountFrom)

  return (
    <div className="mt-4 space-y-3 text-sm">
      <p className="text-txt-med-contrast">
        Maker {offer.local ? 'you' : truncateMaker(offer.maker)} · {swapMethodLabel(offer.swapType)}
      </p>
      <label className="block">
        <span className="text-txt-med-contrast">You receive ({receive})</span>
        <input
          className="bg-body mt-1 w-full rounded-xl border px-3 py-2"
          inputMode="decimal"
          value={receiveWanted}
          onChange={event => onReceiveWanted(event.target.value)}
        />
        <span className="text-txt-med-contrast mt-1 block text-xs">
          Min {formatAmount(offer.minBid, receive)} · max {formatAmount(offer.amountFrom, receive)}
        </span>
      </label>
      <p className="text-txt-high-contrast">
        You send {formatAmount(sendAmount, send)} {send}
      </p>
      <label className="block">
        <span className="text-txt-med-contrast">Receive address ({COIN_NETWORK[receive]})</span>
        <input
          className="bg-body mt-1 w-full rounded-xl border px-3 py-2"
          value={receiveAddress}
          onChange={event => onReceiveAddress(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <label className="block">
        <span className="text-txt-med-contrast">Refund address ({COIN_NETWORK[send]})</span>
        <input
          className="bg-body mt-1 w-full rounded-xl border px-3 py-2"
          value={refundAddress}
          onChange={event => onRefundAddress(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <p className="text-txt-med-contrast text-xs leading-relaxed">
        Addresses stay in this tab. The POC does not send them to Leprechaun, BasicSwap, or any other server.
      </p>
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      {ticket ? (
        <GenericButton colorType="3" size="medium" className="w-full" onClick={onStart}>
          Start simulated swap
        </GenericButton>
      ) : (
        <GenericButton colorType="3" size="medium" className="w-full" onClick={onReview}>
          Review bid
        </GenericButton>
      )}
    </div>
  )
}

function MakeOfferForm({
  send,
  receive,
  sendAmount,
  receiveAmount,
  minBid,
  error,
  onSendAmount,
  onReceiveAmount,
  onMinBid,
  onSubmit
}: {
  send: AtomicCoin
  receive: AtomicCoin
  sendAmount: string
  receiveAmount: string
  minBid: string
  error: string
  onSendAmount: (value: string) => void
  onReceiveAmount: (value: string) => void
  onMinBid: (value: string) => void
  onSubmit: () => void
}) {
  return (
    <div className="space-y-3 p-4">
      <p className="text-txt-med-contrast text-sm leading-relaxed">
        A production maker posts this to BasicSwap and locks nothing until a bid is accepted. This POC adds the offer to the local book only.
      </p>
      <label className="block text-sm">
        <span className="text-txt-med-contrast">You offer ({send})</span>
        <input className="bg-body mt-1 w-full rounded-xl border px-3 py-2" inputMode="decimal" value={sendAmount} onChange={event => onSendAmount(event.target.value)} />
      </label>
      <label className="block text-sm">
        <span className="text-txt-med-contrast">You want ({receive})</span>
        <input
          className="bg-body mt-1 w-full rounded-xl border px-3 py-2"
          inputMode="decimal"
          value={receiveAmount}
          onChange={event => onReceiveAmount(event.target.value)}
        />
      </label>
      <label className="block text-sm">
        <span className="text-txt-med-contrast">Minimum fill ({send})</span>
        <input className="bg-body mt-1 w-full rounded-xl border px-3 py-2" inputMode="decimal" value={minBid} onChange={event => onMinBid(event.target.value)} />
      </label>
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <GenericButton colorType="3" size="medium" onClick={onSubmit}>
        Post local offer
      </GenericButton>
    </div>
  )
}

function ProgressPanel({
  steps,
  stepIndex,
  confirmations,
  done,
  ticket,
  send,
  receive,
  onReset
}: {
  steps: SwapStep[]
  stepIndex: number
  confirmations: number
  done: boolean
  ticket: Ticket | null
  send: AtomicCoin
  receive: AtomicCoin
  onReset: () => void
}) {
  const current = steps[stepIndex]
  return (
    <section className="bg-card mt-6 rounded-2xl border p-4 sm:p-6">
      <p className="text-txt-med-contrast text-xs uppercase">Simulated settlement · demo clock is compressed</p>
      <h2 className="text-txt-high-contrast mt-2 text-2xl font-semibold">{done ? 'Swap complete' : current?.title}</h2>
      {ticket ? (
        <p className="text-txt-med-contrast mt-2 text-sm">
          {formatAmount(ticket.sendAmount, send)} {send} → {formatAmount(ticket.receiveAmount, receive)} {receive}
        </p>
      ) : null}
      <ol className="mt-6 space-y-3">
        {steps.map((step, index) => {
          const state = done || index < stepIndex ? 'done' : index === stepIndex ? 'current' : 'todo'
          return (
            <li key={step.id} className="rounded-xl border p-3">
              <div className="flex items-start gap-3">
                <span
                  className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                    state === 'todo' ? 'bg-body text-txt-med-contrast' : 'bg-green-default text-txt-green-default'
                  }`}
                >
                  {step.id}
                </span>
                <div>
                  <p className="text-txt-high-contrast font-medium">
                    {step.title}
                    <span className="text-txt-med-contrast mt-0.5 block font-mono text-xs">{step.message}</span>
                  </p>
                  <p className="text-txt-med-contrast mt-1 text-sm leading-relaxed">{step.detail}</p>
                  {step.wait && state === 'current' ? (
                    <p className="text-txt-high-contrast mt-2 text-sm">
                      Waiting {Math.min(confirmations, step.wait.needed)}/{step.wait.needed} · {formatWait(step.wait)}
                    </p>
                  ) : null}
                  {step.wait ? <p className="text-txt-med-contrast mt-1 text-xs">{step.wait.reason}</p> : null}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      {done ? (
        <p className="text-txt-med-contrast mt-4 text-sm leading-relaxed">
          In a live swap the received coins would now be in your wallet, after the confirmation waits above. This POC moved nothing. Keep a real
          swap tab open until both chains finish, or the refund path has to run.
        </p>
      ) : (
        <p className="text-txt-med-contrast mt-4 text-sm">A real client would keep this tab, or a browser extension, open until settlement.</p>
      )}
      <div className="mt-4">
        <GenericButton colorType="1" size="medium" onClick={onReset}>
          Back to the book
        </GenericButton>
      </div>
    </section>
  )
}

function TimingList({ send, receive }: { send: AtomicCoin; receive: AtomicCoin }) {
  return (
    <ul className="space-y-2 text-xs">
      {[send, receive].map(coin => (
        <li key={coin}>
          <span className="text-txt-high-contrast font-medium">{coin}</span> · {CHAIN_TIMING[coin].confirmations} conf · {CHAIN_TIMING[coin].note}
        </li>
      ))}
    </ul>
  )
}

function ProductionNotes() {
  return (
    <section className="mt-10 space-y-4">
      <h2 className="text-txt-high-contrast text-2xl font-semibold">What production would need</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <article className="bg-card rounded-2xl border p-5">
          <h3 className="text-txt-high-contrast font-semibold">Engine, not a hosted API</h3>
          <p className="text-txt-med-contrast mt-2 text-sm leading-relaxed">
            BasicSwap&apos;s JSON API lives on the user&apos;s machine at localhost:12700 and can spend wallet funds. A public website cannot call
            that. The browser path is the MIT BasicSwap engine, as CoreSwaps does: keys stay in the page or, better, in an extension. Leprechaun
            would have to ship and keep that engine current.
          </p>
        </article>
        <article className="bg-card rounded-2xl border p-5">
          <h3 className="text-txt-high-contrast font-semibold">Liquidity and makers</h3>
          <p className="text-txt-med-contrast mt-2 text-sm leading-relaxed">
            BTC/XMR is the deep pair. LTC/XMR is usable. ETH, USDT0, and USDC books are thinner and one-sided at times. Offers expire in minutes
            to hours. A public UI still depends on makers staying online through the lock and claim steps.
          </p>
        </article>
        <article className="bg-card rounded-2xl border p-5">
          <h3 className="text-txt-high-contrast font-semibold">Slow on purpose</h3>
          <p className="text-txt-med-contrast mt-2 text-sm leading-relaxed">
            Settlement is on-chain on both sides. Monero needs about 10 confirmations before a new output can be spent. Bitcoin waits at least one
            block, often longer. The eight protocol messages run in sequence, so a finished swap is tens of minutes, not an instant quote.
          </p>
        </article>
        <article className="bg-card rounded-2xl border p-5">
          <h3 className="text-txt-high-contrast font-semibold">Limits of this POC</h3>
          <p className="text-txt-med-contrast mt-2 text-sm leading-relaxed">
            No SMSG or Nostr client, no wallet, no lock transactions, no refunds. Live offers are read from the public markets snapshot in the
            browser. If that snapshot is unreachable, a cached book from this branch is shown. Production would still need a relay or mesh, chain
            backends, and a clear keep-the-tab-open warning.
          </p>
        </article>
      </div>
    </section>
  )
}
