'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { create } from 'qrcode'
import {
  createNewWallet,
  estimateSend,
  hasStoredWallet,
  listSubaddresses,
  listTxs,
  lockWallet,
  newSubaddress,
  readSeed,
  refreshBalances,
  restoreFromSeed,
  restoreViewOnly,
  sendReviewed,
  setWalletNode,
  storedWalletMeta,
  syncWallet,
  unlockWallet,
  validateDestination,
  wipeWallet,
  type OpenWallet,
  type WalletTx
} from '@/lib/xmr-wallet/engine'
import { formatXmr, parseXmrAmount } from '@/lib/xmr-wallet/amount'
import {
  defaultNodeUri,
  isOnionNodeUri,
  onionNodeBlockedReason,
  presetsForNetwork,
  readStoredNodeUri,
  storeNodeUri,
  type WalletNetwork
} from '@/lib/xmr-wallet/nodes'
import { moneroReceiveUri } from '@/lib/xmr-wallet/uri'

type Screen = 'boot' | 'welcome' | 'backup' | 'unlock' | 'wallet'
type Tab = 'overview' | 'receive' | 'send' | 'history' | 'settings'
type Priority = 'unimportant' | 'normal' | 'elevated'

const fieldClass =
  'mt-1 w-full rounded-xl border border-[var(--hairline)] bg-[var(--lawrence)] px-3 py-2.5 text-sm text-[var(--ink)] outline-none focus-visible:border-[var(--lp-emerald-bright)]'
const cardClass = 'rounded-3xl border border-[var(--hairline)] bg-[color-mix(in_oklab,var(--lawrence)_88%,transparent)] p-5 shadow-[0_18px_40px_-28px_rgba(0,0,0,0.65)]'
const primaryBtn =
  'inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--lp-emerald)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--lp-emerald-bright)] hover:text-black disabled:opacity-50'
const ghostBtn =
  'inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--hairline)] px-4 text-sm font-medium text-[var(--ink)] hover:border-[var(--lp-emerald-bright)]'

async function qrDataUrl(text: string): Promise<string> {
  const canvas = document.createElement('canvas')
  const symbol = create(text, { errorCorrectionLevel: 'M' })
  const quiet = 2
  const dim = symbol.modules.size + quiet * 2
  const scale = 8
  canvas.width = dim * scale
  canvas.height = dim * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#06110d'
  for (let row = 0; row < symbol.modules.size; row++) {
    for (let col = 0; col < symbol.modules.size; col++) {
      if (!symbol.modules.get(row, col)) continue
      ctx.fillRect((col + quiet) * scale, (row + quiet) * scale, scale, scale)
    }
  }
  return canvas.toDataURL('image/png')
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return 'Something went wrong. The wallet stayed in this browser.'
}

export function XmrWalletApp() {
  const [screen, setScreen] = useState<Screen>('boot')
  const [tab, setTab] = useState<Tab>('overview')
  const [network, setNetwork] = useState<WalletNetwork>('mainnet')
  const [nodeUri, setNodeUri] = useState(defaultNodeUri('mainnet'))
  const [customNode, setCustomNode] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [seedInput, setSeedInput] = useState('')
  const [viewAddress, setViewAddress] = useState('')
  const [viewKey, setViewKey] = useState('')
  const [restoreHeight, setRestoreHeight] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nodeError, setNodeError] = useState<string | null>(null)
  const [open, setOpen] = useState<OpenWallet | null>(null)
  const [seedBackup, setSeedBackup] = useState('')
  const [seedSaved, setSeedSaved] = useState(false)
  const [showSeed, setShowSeed] = useState(false)
  const [liveSeed, setLiveSeed] = useState('')
  const [balance, setBalance] = useState(0n)
  const [unlocked, setUnlocked] = useState(0n)
  const [address, setAddress] = useState('')
  const [subaddress, setSubaddress] = useState('')
  const [height, setHeight] = useState(0)
  const [syncPercent, setSyncPercent] = useState<number | null>(null)
  const [receiveUri, setReceiveUri] = useState('')
  const [qr, setQr] = useState('')
  const [receiveAmount, setReceiveAmount] = useState('')
  const [sendAddress, setSendAddress] = useState('')
  const [sendAmount, setSendAmount] = useState('')
  const [priority, setPriority] = useState<Priority>('normal')
  const [review, setReview] = useState<{ address: string; amount: bigint; fee: bigint; priority: Priority; estimated: boolean; note: string | null } | null>(null)
  const [txs, setTxs] = useState<WalletTx[]>([])
  const [showEstimate, setShowEstimate] = useState(false)
  const [usd, setUsd] = useState<number | null>(null)
  const [estimateError, setEstimateError] = useState<string | null>(null)

  const onionNote = useMemo(() => onionNodeBlockedReason(nodeUri, typeof window === 'undefined' ? 'https:' : window.location.protocol, typeof window === 'undefined' ? '' : window.location.hostname), [nodeUri])

  const refresh = useCallback(async (session: OpenWallet) => {
    const snap = await refreshBalances(session)
    setBalance(snap.balance)
    setUnlocked(snap.unlocked)
    setAddress(snap.address)
    setHeight(snap.height)
    const subs = await listSubaddresses(session)
    setSubaddress(subs[1] || subs[0] || snap.address)
    setTxs(await listTxs(session))
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const exists = await hasStoredWallet()
        if (cancelled) return
        if (exists) {
          const meta = await storedWalletMeta()
          if (meta) {
            setNetwork(meta.network)
            setNodeUri(readStoredNodeUri(meta.network))
          }
          setScreen('unlock')
        } else {
          setNodeUri(readStoredNodeUri('mainnet'))
          setScreen('welcome')
        }
      } catch (err) {
        if (!cancelled) {
          setError(errorMessage(err))
          setScreen('welcome')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const uri = moneroReceiveUri(subaddress || address, receiveAmount)
    setReceiveUri(uri)
    if (!uri) {
      setQr('')
      return
    }
    void qrDataUrl(uri).then(setQr).catch(() => setQr(''))
  }, [address, subaddress, receiveAmount])

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function applyNode(nextNetwork: WalletNetwork, uri: string) {
    setNetwork(nextNetwork)
    setNodeUri(uri)
    storeNodeUri(nextNetwork, uri)
  }

  async function afterOpen(session: OpenWallet, warning: string | null) {
    setOpen(session)
    setNodeError(warning)
    setPassword('')
    setPasswordConfirm('')
    setScreen('wallet')
    setTab('overview')
    setBusy(true)
    try {
      await refresh(session)
      if (!warning) {
        setSyncPercent(0)
        await syncWallet(session, setSyncPercent)
        await refresh(session)
      }
    } catch (err) {
      setNodeError(errorMessage(err))
    } finally {
      setSyncPercent(null)
      setBusy(false)
    }
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault()
    if (password.length < 8) {
      setError('Use a password of at least 8 characters.')
      return
    }
    if (password !== passwordConfirm) {
      setError('The passwords do not match.')
      return
    }
    await run(async () => {
      const created = await createNewWallet(password, network, nodeUri)
      setSeedBackup(created.seed)
      setSeedSaved(false)
      setOpen(created.open)
      setNodeError(created.nodeError)
      setScreen('backup')
    })
  }

  async function onRestore(event: FormEvent) {
    event.preventDefault()
    if (password.length < 8) {
      setError('Use a password of at least 8 characters.')
      return
    }
    await run(async () => {
      const restored = await restoreFromSeed(password, seedInput, network, Number(restoreHeight) || 0, nodeUri)
      await afterOpen(restored.open, restored.nodeError)
    })
  }

  async function onViewOnly(event: FormEvent) {
    event.preventDefault()
    if (password.length < 8) {
      setError('Use a password of at least 8 characters.')
      return
    }
    await run(async () => {
      const restored = await restoreViewOnly(password, viewAddress, viewKey, network, Number(restoreHeight) || 0, nodeUri)
      await afterOpen(restored.open, restored.nodeError)
    })
  }

  async function onUnlock(event: FormEvent) {
    event.preventDefault()
    await run(async () => {
      const unlockedWallet = await unlockWallet(password, nodeUri)
      await afterOpen(unlockedWallet.open, unlockedWallet.nodeError)
    })
  }

  async function onLock() {
    await run(async () => {
      await lockWallet(open)
      setOpen(null)
      setShowSeed(false)
      setLiveSeed('')
      setReview(null)
      setScreen('unlock')
    })
  }

  async function onSync() {
    if (!open) return
    await run(async () => {
      const warning = await setWalletNode(open, nodeUri)
      setNodeError(warning)
      if (warning) return
      setSyncPercent(0)
      await syncWallet(open, setSyncPercent)
      await refresh(open)
      setSyncPercent(null)
    })
  }

  async function onShowSeed() {
    if (!open) return
    if (showSeed) {
      setShowSeed(false)
      setLiveSeed('')
      return
    }
    await run(async () => {
      setLiveSeed(await readSeed(open))
      setShowSeed(true)
    })
  }

  async function onNewSubaddress() {
    if (!open) return
    await run(async () => {
      setSubaddress(await newSubaddress(open))
    })
  }

  async function onReviewSend(event: FormEvent) {
    event.preventDefault()
    if (!open) return
    const amount = parseXmrAmount(sendAmount)
    if (!amount || amount <= 0n) {
      setError('Enter an amount in XMR.')
      return
    }
    await run(async () => {
      const valid = await validateDestination(sendAddress, open.network)
      if (!valid) throw new Error('That is not a valid Monero address for this network.')
      const estimate = await estimateSend(open, sendAddress, amount, priority, nodeUri)
      setReview({ ...estimate, priority })
    })
  }

  async function onConfirmSend() {
    if (!open || !review) return
    await run(async () => {
      await sendReviewed(open, review.address, review.amount, review.priority)
      setReview(null)
      setSendAddress('')
      setSendAmount('')
      await refresh(open)
      setTab('history')
    })
  }

  async function onShowEstimate() {
    setShowEstimate(true)
    setEstimateError(null)
    try {
      const res = await fetch('/api/xmr-price')
      const data = (await res.json()) as { usd?: unknown }
      if (typeof data.usd === 'number' && Number.isFinite(data.usd) && data.usd > 0) setUsd(data.usd)
      else setEstimateError('No fiat estimate is available right now.')
    } catch {
      setEstimateError('No fiat estimate is available right now.')
    }
  }

  async function onWipe() {
    if (!window.confirm('Remove the encrypted wallet from this browser? You will need the seed to restore it.')) return
    await run(async () => {
      await wipeWallet(open)
      setOpen(null)
      setScreen('welcome')
    })
  }

  const fiat =
    showEstimate && usd
      ? (Number(formatXmr(balance)) * usd).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
      : null

  return (
    <div className="xmr-wallet mx-auto w-full max-w-5xl">
      <section className="xmr-wallet-hero bg-transparent px-5 py-8 text-center sm:px-10">
        {/* Transparent PNG: the leaf and glow sit directly on the page background. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/cannabis-leaf-emboss.png"
          alt="Embossed cannabis leaf"
          width={1024}
          height={1024}
          className="mx-auto h-44 w-44 bg-transparent object-contain shadow-none sm:h-56 sm:w-56"
        />
        <p className="mt-4 text-xs font-semibold tracking-[0.22em] text-[var(--lp-emerald-bright)] uppercase">Non-custodial</p>
        <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-3xl text-[var(--ink)] sm:text-4xl">Monero wallet</h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Create, restore, receive, and send Monero in this browser. The seed, keys, and password never leave this device. There is no account and no
          server-side wallet.
        </p>
      </section>

      {error ? (
        <p role="alert" className="mt-4 rounded-2xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-100">
          {error}
        </p>
      ) : null}
      {nodeError ? (
        <p role="status" data-testid="node-error" className="mt-4 rounded-2xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-50">
          {nodeError}
        </p>
      ) : null}

      {screen === 'boot' ? <p className="mt-8 text-center text-sm text-[var(--ink-muted)]">Opening the wallet…</p> : null}

      {screen === 'welcome' ? (
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <form className={cardClass} onSubmit={onCreate}>
            <h2 className="text-xl font-semibold text-[var(--ink)]">Create wallet</h2>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">A new 25-word seed is generated here. Write it down before you continue.</p>
            <NetworkNodeFields
              network={network}
              nodeUri={nodeUri}
              customNode={customNode}
              onionNote={onionNote}
              onNetwork={next => {
                const uri = defaultNodeUri(next)
                applyNode(next, uri)
              }}
              onNode={uri => applyNode(network, uri)}
              onCustom={setCustomNode}
              onUseCustom={() => customNode.trim() && applyNode(network, customNode.trim())}
            />
            <label className="mt-4 block text-sm">
              Password
              <input className={fieldClass} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
            </label>
            <label className="mt-3 block text-sm">
              Confirm password
              <input className={fieldClass} type="password" autoComplete="new-password" value={passwordConfirm} onChange={e => setPasswordConfirm(e.target.value)} />
            </label>
            <button className={`${primaryBtn} mt-5`} type="submit" disabled={busy}>
              {busy ? 'Creating…' : 'Create wallet'}
            </button>
          </form>

          <div className="grid gap-5">
            <form className={cardClass} onSubmit={onRestore}>
              <h2 className="text-xl font-semibold text-[var(--ink)]">Restore from seed</h2>
              <label className="mt-4 block text-sm">
                25-word seed
                <textarea className={`${fieldClass} min-h-24`} value={seedInput} onChange={e => setSeedInput(e.target.value)} autoComplete="off" spellCheck={false} />
              </label>
              <label className="mt-3 block text-sm">
                Restore height (optional)
                <input className={fieldClass} inputMode="numeric" value={restoreHeight} onChange={e => setRestoreHeight(e.target.value)} />
              </label>
              <label className="mt-3 block text-sm">
                Password
                <input className={fieldClass} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
              </label>
              <button className={`${primaryBtn} mt-5`} type="submit" disabled={busy}>
                Restore wallet
              </button>
            </form>

            <form className={cardClass} onSubmit={onViewOnly}>
              <h2 className="text-xl font-semibold text-[var(--ink)]">View-only restore</h2>
              <p className="mt-2 text-sm text-[var(--ink-muted)]">Watch incoming funds with the primary address and private view key. This cannot spend.</p>
              <label className="mt-4 block text-sm">
                Primary address
                <input className={fieldClass} value={viewAddress} onChange={e => setViewAddress(e.target.value)} autoComplete="off" spellCheck={false} />
              </label>
              <label className="mt-3 block text-sm">
                Private view key
                <input className={fieldClass} value={viewKey} onChange={e => setViewKey(e.target.value)} autoComplete="off" spellCheck={false} />
              </label>
              <label className="mt-3 block text-sm">
                Password
                <input className={fieldClass} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
              </label>
              <button className={`${ghostBtn} mt-5`} type="submit" disabled={busy}>
                Restore view-only
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {screen === 'backup' ? (
        <section className={`${cardClass} mt-6`}>
          <h2 className="text-xl font-semibold text-[var(--ink)]">Back up your seed</h2>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">Anyone with these 25 words can spend the wallet. Store them offline. They are not saved on a server.</p>
          <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5" data-testid="seed-backup">
            {seedBackup.split(' ').map((word, index) => (
              <li key={`${word}-${index}`} className="rounded-xl border border-[var(--hairline)] px-2 py-2 text-sm">
                <span className="mr-1 text-[var(--ink-muted)]">{index + 1}.</span>
                {word}
              </li>
            ))}
          </ol>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={seedSaved} onChange={e => setSeedSaved(e.target.checked)} />
            I wrote down the seed
          </label>
          <button
            className={`${primaryBtn} mt-5`}
            type="button"
            disabled={!seedSaved || !open || busy}
            onClick={() => open && void afterOpen(open, nodeError)}
          >
            Continue to wallet
          </button>
        </section>
      ) : null}

      {screen === 'unlock' ? (
        <form className={`${cardClass} mx-auto mt-6 max-w-md`} onSubmit={onUnlock}>
          <h2 className="text-xl font-semibold text-[var(--ink)]">Unlock wallet</h2>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">The encrypted wallet is stored only in this browser.</p>
          <label className="mt-4 block text-sm">
            Password
            <input className={fieldClass} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
          </label>
          <div className="mt-5 flex flex-wrap gap-3">
            <button className={primaryBtn} type="submit" disabled={busy}>
              {busy ? 'Unlocking…' : 'Unlock'}
            </button>
            <button className={ghostBtn} type="button" onClick={() => void onWipe()} disabled={busy}>
              Remove wallet
            </button>
          </div>
        </form>
      ) : null}

      {screen === 'wallet' && open ? (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(['overview', 'receive', 'send', 'history', 'settings'] as Tab[]).map(id => (
                <button
                  key={id}
                  type="button"
                  className={tab === id ? primaryBtn : ghostBtn}
                  onClick={() => {
                    setTab(id)
                    setReview(null)
                  }}
                >
                  {id === 'overview' ? 'Wallet' : id[0].toUpperCase() + id.slice(1)}
                </button>
              ))}
            </div>
            <button className={ghostBtn} type="button" onClick={() => void onLock()} disabled={busy}>
              Lock
            </button>
          </div>

          {tab === 'overview' ? (
            <section className={`${cardClass} mt-5`} data-testid="wallet-dashboard">
              <p className="text-sm text-[var(--ink-muted)]">{open.viewOnly ? 'View-only wallet' : 'Spend wallet'} · {open.network}</p>
              <p className="mt-2 text-3xl font-semibold text-[var(--ink)]">{formatXmr(balance)} XMR</p>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">Unlocked: {formatXmr(unlocked)} XMR</p>
              {fiat ? <p className="mt-1 text-sm text-[var(--ink-muted)]">About {fiat}</p> : null}
              {estimateError ? <p className="mt-1 text-sm text-amber-200">{estimateError}</p> : null}
              <div className="mt-4 flex flex-wrap gap-3">
                <button className={ghostBtn} type="button" onClick={() => void onShowEstimate()}>
                  Show estimate
                </button>
                <button className={ghostBtn} type="button" onClick={() => void onSync()} disabled={busy}>
                  {syncPercent !== null ? `Syncing ${Math.round(syncPercent * 100)}%` : 'Sync'}
                </button>
                {!open.viewOnly ? (
                  <button className={ghostBtn} type="button" onClick={() => void onShowSeed()} aria-pressed={showSeed}>
                    {showSeed ? 'Hide seed' : 'Show seed'}
                  </button>
                ) : null}
              </div>
              <p className="mt-4 break-all text-sm text-[var(--ink-muted)]">Height {height > 0 ? height : '—'}</p>
              <p className="mt-2 break-all font-mono text-xs text-[var(--ink)]">{address}</p>
              {showSeed ? (
                <p className="mt-4 rounded-2xl border border-[var(--hairline)] p-3 text-sm leading-relaxed" data-testid="live-seed">
                  {liveSeed}
                </p>
              ) : null}
            </section>
          ) : null}

          {tab === 'receive' ? (
            <section className={`${cardClass} mt-5`} data-testid="wallet-receive">
              <h2 className="text-xl font-semibold text-[var(--ink)]">Receive</h2>
              <p className="mt-2 text-sm text-[var(--ink-muted)]">Share a subaddress. The QR encodes a monero: payment URI.</p>
              <label className="mt-4 block text-sm">
                Amount (optional)
                <input className={fieldClass} value={receiveAmount} onChange={e => setReceiveAmount(e.target.value)} inputMode="decimal" />
              </label>
              <p className="mt-4 break-all font-mono text-xs">{subaddress || address}</p>
              <p className="mt-2 break-all text-xs text-[var(--ink-muted)]" data-testid="receive-uri">
                {receiveUri}
              </p>
              {qr ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qr} alt="Monero payment QR" width={240} height={240} className="mt-4 rounded-2xl bg-white p-3" data-testid="receive-qr" />
              ) : null}
              <div className="mt-4 flex flex-wrap gap-3">
                <button className={ghostBtn} type="button" onClick={() => void navigator.clipboard.writeText(subaddress || address)}>
                  Copy address
                </button>
                <button className={ghostBtn} type="button" onClick={() => void onNewSubaddress()} disabled={busy}>
                  New subaddress
                </button>
              </div>
              <p className="mt-4 break-all text-xs text-[var(--ink-muted)]">Primary address: {address}</p>
            </section>
          ) : null}

          {tab === 'send' ? (
            <section className={`${cardClass} mt-5`} data-testid="wallet-send">
              {open.viewOnly ? (
                <p>A view-only wallet cannot send.</p>
              ) : review ? (
                <div data-testid="send-review">
                  <h2 className="text-xl font-semibold text-[var(--ink)]">Review send</h2>
                  <dl className="mt-4 space-y-2 text-sm">
                    <div>
                      <dt className="text-[var(--ink-muted)]">To</dt>
                      <dd className="break-all font-mono text-xs">{review.address}</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--ink-muted)]">Amount</dt>
                      <dd>{formatXmr(review.amount)} XMR</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--ink-muted)]">Fee</dt>
                      <dd>
                        {formatXmr(review.fee)} XMR{review.estimated ? ' (estimate)' : ''}
                      </dd>
                    </div>
                    {review.note ? <p className="text-sm text-amber-100">{review.note}</p> : null}
                    <div>
                      <dt className="text-[var(--ink-muted)]">Priority</dt>
                      <dd>{review.priority}</dd>
                    </div>
                  </dl>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button className={primaryBtn} type="button" onClick={() => void onConfirmSend()} disabled={busy}>
                      Confirm and send
                    </button>
                    <button className={ghostBtn} type="button" onClick={() => setReview(null)}>
                      Back
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={onReviewSend}>
                  <h2 className="text-xl font-semibold text-[var(--ink)]">Send</h2>
                  <label className="mt-4 block text-sm">
                    Address
                    <input className={fieldClass} value={sendAddress} onChange={e => setSendAddress(e.target.value)} autoComplete="off" spellCheck={false} />
                  </label>
                  <label className="mt-3 block text-sm">
                    Amount (XMR)
                    <input className={fieldClass} value={sendAmount} onChange={e => setSendAmount(e.target.value)} inputMode="decimal" />
                  </label>
                  <label className="mt-3 block text-sm">
                    Fee priority
                    <select className={fieldClass} value={priority} onChange={e => setPriority(e.target.value as Priority)}>
                      <option value="unimportant">Unimportant</option>
                      <option value="normal">Normal</option>
                      <option value="elevated">Elevated</option>
                    </select>
                  </label>
                  <button className={`${primaryBtn} mt-5`} type="submit" disabled={busy}>
                    Review send
                  </button>
                </form>
              )}
            </section>
          ) : null}

          {tab === 'history' ? (
            <section className={`${cardClass} mt-5`}>
              <h2 className="text-xl font-semibold text-[var(--ink)]">History</h2>
              {txs.length === 0 ? <p className="mt-3 text-sm text-[var(--ink-muted)]">No transactions yet.</p> : null}
              <ul className="mt-4 space-y-3">
                {txs.map(tx => (
                  <li key={tx.hash} className="rounded-2xl border border-[var(--hairline)] px-3 py-3 text-sm">
                    <p>
                      {tx.incoming ? 'Received' : 'Sent'} {formatXmr(tx.amount)} XMR {tx.confirmed ? '' : '· pending'}
                    </p>
                    <p className="mt-1 break-all font-mono text-xs text-[var(--ink-muted)]">{tx.hash}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {tab === 'settings' ? (
            <section className={`${cardClass} mt-5`}>
              <h2 className="text-xl font-semibold text-[var(--ink)]">Remote node</h2>
              <p className="mt-2 text-sm text-[var(--ink-muted)]">
                The wallet talks to a remote node from this browser. Tor/onion nodes only work from a Tor-capable browser. They fail under HTTPS because
                of mixed content.
              </p>
              <NetworkNodeFields
                network={network}
                nodeUri={nodeUri}
                customNode={customNode}
                onionNote={onionNote}
                onNetwork={next => applyNode(next, defaultNodeUri(next))}
                onNode={uri => applyNode(network, uri)}
                onCustom={setCustomNode}
                onUseCustom={() => customNode.trim() && applyNode(network, customNode.trim())}
              />
              <button className={`${primaryBtn} mt-5`} type="button" onClick={() => void onSync()} disabled={busy}>
                Use this node
              </button>
              <button className={`${ghostBtn} mt-3`} type="button" onClick={() => void onWipe()}>
                Remove wallet from this browser
              </button>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function NetworkNodeFields({
  network,
  nodeUri,
  customNode,
  onionNote,
  onNetwork,
  onNode,
  onCustom,
  onUseCustom
}: {
  network: WalletNetwork
  nodeUri: string
  customNode: string
  onionNote: string | null
  onNetwork: (network: WalletNetwork) => void
  onNode: (uri: string) => void
  onCustom: (uri: string) => void
  onUseCustom: () => void
}) {
  const presets = presetsForNetwork(network)
  return (
    <div className="mt-4">
      <label className="block text-sm">
        Network
        <select className={fieldClass} value={network} onChange={e => onNetwork(e.target.value as WalletNetwork)}>
          <option value="mainnet">Mainnet</option>
          <option value="stagenet">Stagenet</option>
        </select>
      </label>
      <label className="mt-3 block text-sm">
        Remote node
        <select className={fieldClass} value={presets.some(preset => preset.uri === nodeUri) ? nodeUri : 'custom'} onChange={e => e.target.value !== 'custom' && onNode(e.target.value)}>
          {presets.map(preset => (
            <option key={preset.id} value={preset.uri}>
              {preset.label}
              {preset.onion ? ' (Tor)' : ''}
            </option>
          ))}
          <option value="custom">Custom node</option>
        </select>
      </label>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input className={fieldClass} placeholder="https://node.example:18081" value={customNode} onChange={e => onCustom(e.target.value)} />
        <button className={ghostBtn} type="button" onClick={onUseCustom}>
          Use custom
        </button>
      </div>
      <p className="mt-2 break-all text-xs text-[var(--ink-muted)]">{nodeUri}</p>
      {isOnionNodeUri(nodeUri) ? (
        <p className="mt-2 text-xs text-amber-100">
          {onionNote || 'This is a Tor onion node. Use Tor Browser. A normal HTTPS page cannot load it.'}
        </p>
      ) : null}
    </div>
  )
}
