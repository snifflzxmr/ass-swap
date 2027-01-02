'use client'

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'qrcode'
import { SiteAnchor } from '@/components/site-link'
import {
  activeWalletId,
  addAddressBook,
  changeWalletPassword,
  createNewWallet,
  deleteAddressBook,
  hasStoredWallet,
  listAddressBook,
  listSubaddressInfo,
  listTxs,
  listWallets,
  lockWallet,
  newSubaddress,
  prepareSend,
  readKeys,
  readSeed,
  refreshBalances,
  relayPrepared,
  removeWallet,
  renameWallet,
  restoreFromKeys,
  restoreFromSeed,
  seedLanguages,
  selectWallet,
  setSubaddressLabel,
  setTxNote,
  setWalletNode,
  startBackgroundSync,
  syncWallet,
  unlockWallet,
  validateDestination,
  wipeWallet,
  type AddressBookItem,
  type OpenWallet,
  type PreparedSend,
  type Priority,
  type SubaddressInfo,
  type WalletTx
} from '@/lib/xmr-wallet/engine'
import type { WalletRecordMeta } from '@/lib/xmr-wallet/storage'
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
import { moneroReceiveUri, parseMoneroUri } from '@/lib/xmr-wallet/uri'

type Screen = 'boot' | 'welcome' | 'backup' | 'unlock' | 'wallet'
type Tab = 'overview' | 'receive' | 'send' | 'history' | 'swap' | 'settings'
type RestoreMode = 'seed' | 'keys' | 'view'
type StartMode = 'date' | 'height'

const AUTO_LOCK_KEY = 'ass-wallet-auto-lock-minutes'
const AUTO_LOCK_CHOICES = [5, 10, 30, 60, 0]

const fieldClass =
  'mt-1 w-full rounded-xl border border-[var(--hairline)] bg-[var(--lawrence)] px-3 py-2.5 text-sm text-[var(--ink)] outline-none focus-visible:border-[var(--lp-emerald-bright)]'
const cardClass = 'rounded-3xl border border-[var(--hairline)] bg-[color-mix(in_oklab,var(--lawrence)_88%,transparent)] p-5 shadow-[0_18px_40px_-28px_rgba(0,0,0,0.65)]'
const primaryBtn =
  'inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--lp-emerald)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--lp-emerald-bright)] hover:text-black disabled:opacity-50'
const ghostBtn =
  'inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--hairline)] px-4 text-sm font-medium text-[var(--ink)] hover:border-[var(--lp-emerald-bright)] disabled:opacity-50'
const smallBtn =
  'inline-flex min-h-9 items-center justify-center rounded-full border border-[var(--hairline)] px-3 text-xs font-medium text-[var(--ink)] hover:border-[var(--lp-emerald-bright)]'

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
  ctx.fillStyle = '#141414'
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

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Clipboard can be blocked; the text is still on screen to copy by hand.
  }
}

function shortAddress(address: string): string {
  return address.length > 20 ? address.slice(0, 10) + '…' + address.slice(-8) : address
}

function formatWhen(timestamp: number | null): string {
  if (!timestamp) return ''
  const ms = timestamp > 1e12 ? timestamp : timestamp * 1000
  return new Date(ms).toLocaleString()
}

export function XmrWalletApp() {
  const [screen, setScreen] = useState<Screen>('boot')
  const [tab, setTab] = useState<Tab>('overview')
  const [network, setNetwork] = useState<WalletNetwork>('mainnet')
  const [nodeUri, setNodeUri] = useState(defaultNodeUri('mainnet'))
  const [customNode, setCustomNode] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [label, setLabel] = useState('')
  const [language, setLanguage] = useState('English')
  const [languages, setLanguages] = useState<string[]>(['English'])
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('seed')
  const [seedInput, setSeedInput] = useState('')
  const [seedOffset, setSeedOffset] = useState('')
  const [viewAddress, setViewAddress] = useState('')
  const [viewKey, setViewKey] = useState('')
  const [spendKey, setSpendKey] = useState('')
  const [startMode, setStartMode] = useState<StartMode>('date')
  const [restoreDate, setRestoreDate] = useState('')
  const [restoreHeight, setRestoreHeight] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [nodeError, setNodeError] = useState<string | null>(null)
  const [open, setOpen] = useState<OpenWallet | null>(null)
  const [wallets, setWallets] = useState<WalletRecordMeta[]>([])
  const [unlockId, setUnlockId] = useState<string | null>(null)
  const [addingWallet, setAddingWallet] = useState(false)
  const [seedBackup, setSeedBackup] = useState('')
  const [seedSaved, setSeedSaved] = useState(false)
  const [showSeed, setShowSeed] = useState(false)
  const [liveSeed, setLiveSeed] = useState('')
  const [liveKeys, setLiveKeys] = useState<{ address: string; viewKey: string; spendKey: string | null; language: string | null } | null>(null)
  const [balance, setBalance] = useState(0n)
  const [unlocked, setUnlocked] = useState(0n)
  const [address, setAddress] = useState('')
  const [height, setHeight] = useState(0)
  const [daemonHeight, setDaemonHeight] = useState(0)
  const [sync, setSync] = useState<{ percent: number; height: number; endHeight: number } | null>(null)
  const [subs, setSubs] = useState<SubaddressInfo[]>([])
  const [selectedSub, setSelectedSub] = useState(0)
  const [newSubLabel, setNewSubLabel] = useState('')
  const [editLabel, setEditLabel] = useState('')
  const [qr, setQr] = useState('')
  const [receiveAmount, setReceiveAmount] = useState('')
  const [receiveDescription, setReceiveDescription] = useState('')
  const [sendAddress, setSendAddress] = useState('')
  const [sendAmount, setSendAmount] = useState('')
  const [sweep, setSweep] = useState(false)
  const [priority, setPriority] = useState<Priority>('normal')
  const [prepared, setPrepared] = useState<PreparedSend | null>(null)
  const [sentHashes, setSentHashes] = useState<string[]>([])
  const [txs, setTxs] = useState<WalletTx[]>([])
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})
  const [book, setBook] = useState<AddressBookItem[]>([])
  const [bookAddress, setBookAddress] = useState('')
  const [bookName, setBookName] = useState('')
  const [showEstimate, setShowEstimate] = useState(false)
  const [usd, setUsd] = useState<number | null>(null)
  const [estimateError, setEstimateError] = useState<string | null>(null)
  const [autoLock, setAutoLock] = useState(10)
  const [newPassword, setNewPassword] = useState('')
  const [renameDraft, setRenameDraft] = useState('')
  const [bundleCheck, setBundleCheck] = useState<string | null>(null)
  const openRef = useRef<OpenWallet | null>(null)
  openRef.current = open

  const onionNote = useMemo(
    () => onionNodeBlockedReason(nodeUri, typeof window === 'undefined' ? 'https:' : window.location.protocol, typeof window === 'undefined' ? '' : window.location.hostname),
    [nodeUri]
  )

  const selected = subs.find(sub => sub.index === selectedSub) ?? subs[0]
  const receiveAddress = selected?.address || address
  const receiveUri = useMemo(
    () => moneroReceiveUri(receiveAddress, receiveAmount, receiveDescription),
    [receiveAddress, receiveAmount, receiveDescription]
  )

  const refreshWallets = useCallback(async () => {
    const list = await listWallets()
    setWallets(list)
    return list
  }, [])

  const refresh = useCallback(async (session: OpenWallet) => {
    const snap = await refreshBalances(session)
    setBalance(snap.balance)
    setUnlocked(snap.unlocked)
    setAddress(snap.address)
    setHeight(snap.height)
    setDaemonHeight(snap.daemonHeight)
    setSubs(await listSubaddressInfo(session))
    setTxs(await listTxs(session))
    setBook(await listAddressBook(session))
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const exists = await hasStoredWallet()
        if (cancelled) return
        try {
          const saved = Number(window.localStorage.getItem(AUTO_LOCK_KEY))
          if (AUTO_LOCK_CHOICES.includes(saved) && window.localStorage.getItem(AUTO_LOCK_KEY) !== null) setAutoLock(saved)
        } catch {
          // Keep the default.
        }
        if (exists) {
          const list = await refreshWallets()
          const active = await activeWalletId()
          const meta = list.find(item => item.id === active) ?? list[0]
          if (meta) {
            setUnlockId(meta.id)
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
    void seedLanguages().then(list => {
      if (!cancelled) setLanguages(list)
    })
    return () => {
      cancelled = true
    }
  }, [refreshWallets])

  useEffect(() => {
    if (!receiveUri) {
      setQr('')
      return
    }
    void qrDataUrl(receiveUri).then(setQr).catch(() => setQr(''))
  }, [receiveUri])

  const lockNow = useCallback(async (reason?: string) => {
    const session = openRef.current
    if (!session) return
    await lockWallet(session)
    setOpen(null)
    setShowSeed(false)
    setLiveSeed('')
    setLiveKeys(null)
    setPrepared(null)
    setSeedBackup('')
    setUnlockId(session.id)
    await refreshWallets()
    setScreen('unlock')
    if (reason) setNotice(reason)
  }, [refreshWallets])

  // Auto-lock after inactivity.
  useEffect(() => {
    if (screen !== 'wallet' || !open || autoLock <= 0) return
    let timer = window.setTimeout(() => void lockNow('Locked after ' + autoLock + ' minutes of inactivity.'), autoLock * 60_000)
    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void lockNow('Locked after ' + autoLock + ' minutes of inactivity.'), autoLock * 60_000)
    }
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const
    events.forEach(name => window.addEventListener(name, reset, { passive: true }))
    return () => {
      window.clearTimeout(timer)
      events.forEach(name => window.removeEventListener(name, reset))
    }
  }, [screen, open, autoLock, lockNow])

  // Save and close the wallet when the page goes away.
  useEffect(() => {
    const onHide = () => {
      const session = openRef.current
      if (session) void lockWallet(session)
    }
    window.addEventListener('pagehide', onHide)
    return () => window.removeEventListener('pagehide', onHide)
  }, [])

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    setNotice(null)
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

  function restoreStart() {
    if (startMode === 'height') return { height: Number(restoreHeight) || 0 }
    return restoreDate ? { date: restoreDate } : {}
  }

  async function afterOpen(session: OpenWallet, warning: string | null) {
    setOpen(session)
    setNodeError(warning)
    setPassword('')
    setPasswordConfirm('')
    setSeedInput('')
    setSpendKey('')
    setViewKey('')
    setAddingWallet(false)
    setScreen('wallet')
    setTab('overview')
    setSelectedSub(0)
    setRenameDraft(session.label)
    await refreshWallets()
    setBusy(true)
    try {
      await refresh(session)
      if (!warning) {
        setSync({ percent: 0, height: 0, endHeight: 0 })
        await syncWallet(session, progress => setSync({ percent: progress.percent, height: progress.height, endHeight: progress.endHeight }))
        await refresh(session)
        await startBackgroundSync(session)
      }
    } catch (err) {
      setNodeError(errorMessage(err))
    } finally {
      setSync(null)
      setBusy(false)
    }
  }

  function checkNewPassword(): boolean {
    if (password.length < 8) {
      setError('Use a password of at least 8 characters.')
      return false
    }
    if (password !== passwordConfirm) {
      setError('The passwords do not match.')
      return false
    }
    return true
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault()
    if (!checkNewPassword()) return
    await run(async () => {
      const created = await createNewWallet(password, network, nodeUri, language, label)
      setSeedBackup(created.seed)
      setSeedSaved(false)
      setOpen(created.open)
      setNodeError(created.nodeError)
      setScreen('backup')
    })
  }

  async function onRestore(event: FormEvent) {
    event.preventDefault()
    if (!checkNewPassword()) return
    await run(async () => {
      if (restoreMode === 'seed') {
        const restored = await restoreFromSeed(password, seedInput, network, restoreStart(), nodeUri, seedOffset, label)
        await afterOpen(restored.open, restored.nodeError)
      } else {
        const restored = await restoreFromKeys(
          password,
          viewAddress,
          viewKey,
          restoreMode === 'view' ? '' : spendKey,
          network,
          restoreStart(),
          nodeUri,
          label
        )
        await afterOpen(restored.open, restored.nodeError)
      }
    })
  }

  async function onUnlock(event: FormEvent) {
    event.preventDefault()
    await run(async () => {
      const unlockedWallet = await unlockWallet(password, nodeUri, unlockId ?? undefined)
      await afterOpen(unlockedWallet.open, unlockedWallet.nodeError)
    })
  }

  async function onSync() {
    if (!open) return
    await run(async () => {
      const warning = await setWalletNode(open, nodeUri)
      setNodeError(warning)
      if (warning) return
      setSync({ percent: 0, height: 0, endHeight: 0 })
      await syncWallet(open, progress => setSync({ percent: progress.percent, height: progress.height, endHeight: progress.endHeight }))
      await refresh(open)
    })
    setSync(null)
  }

  async function onShowSeed() {
    if (!open) return
    await run(async () => {
      setLiveSeed(await readSeed(open))
      setShowSeed(true)
    })
  }

  async function onShowKeys() {
    if (!open) return
    await run(async () => {
      setLiveKeys(await readKeys(open))
    })
  }

  async function onNewSubaddress() {
    if (!open) return
    await run(async () => {
      const created = await newSubaddress(open, newSubLabel)
      const list = await listSubaddressInfo(open)
      setSubs(list)
      const found = list.find(sub => sub.address === created)
      if (found) setSelectedSub(found.index)
      setNewSubLabel('')
    })
  }

  async function onSaveSubLabel() {
    if (!open || !selected) return
    await run(async () => {
      await setSubaddressLabel(open, selected.index, editLabel)
      setSubs(await listSubaddressInfo(open))
      setNotice('Label saved.')
    })
  }

  async function onReviewSend(event: FormEvent) {
    event.preventDefault()
    if (!open) return
    const parsed = parseMoneroUri(sendAddress)
    const destination = parsed?.address ?? sendAddress.trim()
    const amount = sweep ? null : parseXmrAmount(sendAmount)
    if (!sweep && (!amount || amount <= 0n)) {
      setError('Enter an amount in XMR.')
      return
    }
    setSentHashes([])
    await run(async () => {
      const valid = await validateDestination(destination, open.network)
      if (!valid) throw new Error('That is not a valid Monero address for this network.')
      const next = sweep
        ? await prepareSend(open, { kind: 'sweep', address: destination }, priority, nodeUri)
        : await prepareSend(open, { kind: 'send', address: destination, amount: amount as bigint }, priority, nodeUri)
      setPrepared(next)
    })
  }

  async function onConfirmSend() {
    if (!open || !prepared) return
    await run(async () => {
      const hashes = await relayPrepared(open, prepared)
      setPrepared(null)
      setSentHashes(hashes)
      setSendAddress('')
      setSendAmount('')
      setSweep(false)
      await refresh(open)
    })
  }

  async function onSaveNote(hash: string) {
    if (!open) return
    await run(async () => {
      await setTxNote(open, hash, noteDrafts[hash] ?? '')
      setTxs(await listTxs(open))
      setNotice('Note saved.')
    })
  }

  async function onAddBook(event: FormEvent) {
    event.preventDefault()
    if (!open) return
    await run(async () => {
      if (!(await validateDestination(bookAddress, open.network))) throw new Error('That is not a valid Monero address for this network.')
      await addAddressBook(open, bookAddress, bookName)
      setBook(await listAddressBook(open))
      setBookAddress('')
      setBookName('')
    })
  }

  async function onDeleteBook(index: number) {
    if (!open) return
    await run(async () => {
      await deleteAddressBook(open, index)
      setBook(await listAddressBook(open))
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

  async function onRemoveCurrent() {
    if (!open) return
    if (!window.confirm('Remove "' + open.label + '" from this browser? You will need its seed or keys to restore it.')) return
    await run(async () => {
      await lockWallet(open)
      await removeWallet(open.id)
      setOpen(null)
      const list = await refreshWallets()
      if (list.length) {
        const active = await activeWalletId()
        setUnlockId(active)
        setScreen('unlock')
      } else {
        setScreen('welcome')
      }
    })
  }

  async function onRemoveLocked(id: string) {
    const meta = wallets.find(item => item.id === id)
    if (!window.confirm('Remove "' + (meta?.label ?? 'this wallet') + '" from this browser? You will need its seed or keys to restore it.')) return
    await run(async () => {
      await removeWallet(id)
      const list = await refreshWallets()
      if (!list.length) setScreen('welcome')
      else setUnlockId((await activeWalletId()) ?? list[0].id)
    })
  }

  async function onWipeAll() {
    if (!window.confirm('Remove every wallet stored in this browser? You will need each seed or keys to restore them.')) return
    await run(async () => {
      await wipeWallet(open)
      setOpen(null)
      setWallets([])
      setScreen('welcome')
    })
  }

  async function onSwitchWallet(id: string) {
    if (!open || id === open.id) return
    await run(async () => {
      await lockWallet(open)
      setOpen(null)
      selectWallet(id)
      setUnlockId(id)
      setShowSeed(false)
      setLiveSeed('')
      setLiveKeys(null)
      setPrepared(null)
      setScreen('unlock')
    })
  }

  async function onRename() {
    if (!open) return
    await run(async () => {
      await renameWallet(open.id, renameDraft)
      setOpen({ ...open, label: renameDraft.trim().slice(0, 40) || open.label })
      await refreshWallets()
      setNotice('Wallet renamed.')
    })
  }

  async function onChangePassword(event: FormEvent) {
    event.preventDefault()
    if (!open) return
    if (newPassword.length < 8) {
      setError('Use a password of at least 8 characters.')
      return
    }
    await run(async () => {
      await changeWalletPassword(open, newPassword)
      setNewPassword('')
      setNotice('Password changed.')
    })
  }

  function onAutoLock(minutes: number) {
    setAutoLock(minutes)
    try {
      window.localStorage.setItem(AUTO_LOCK_KEY, String(minutes))
    } catch {
      // Preference is optional.
    }
  }

  async function onCheckBundle() {
    setBundleCheck('Checking…')
    try {
      const manifestRes = await fetch('/build-manifest.json', { cache: 'no-store' })
      const manifest = (await manifestRes.json()) as { commit?: string; assets?: { path: string; sha256: string }[] }
      const assets = manifest.assets ?? []
      const scripts = new Set<string>()
      document.querySelectorAll('script[src]').forEach(node => {
        const src = (node as HTMLScriptElement).src
        if (src.startsWith(window.location.origin)) scripts.add(new URL(src).pathname)
      })
      performance.getEntriesByType('resource').forEach(entry => {
        const url = new URL(entry.name)
        if (url.origin === window.location.origin && url.pathname.startsWith('/_next/static/') && url.pathname.endsWith('.js')) scripts.add(url.pathname)
      })
      scripts.add('/monero.worker.js')
      let matched = 0
      const mismatched: string[] = []
      const unknown: string[] = []
      for (const path of scripts) {
        const entry = assets.find(asset => asset.path === path)
        if (!entry) {
          unknown.push(path)
          continue
        }
        const bytes = await (await fetch(path, { cache: 'no-store' })).arrayBuffer()
        const digest = await crypto.subtle.digest('SHA-256', bytes)
        const hex = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('')
        if (hex === entry.sha256) matched++
        else mismatched.push(path)
      }
      if (mismatched.length) setBundleCheck('Mismatch: ' + mismatched.join(', ') + ' does not match the published manifest. Do not use this wallet until you know why.')
      else setBundleCheck(matched + ' files match the build manifest' + (manifest.commit ? ' for commit ' + manifest.commit.slice(0, 12) : '') + (unknown.length ? '. ' + unknown.length + ' files are not listed (development builds have no manifest entries).' : '.'))
    } catch {
      setBundleCheck('Could not check the bundle right now.')
    }
  }

  const fiat =
    showEstimate && usd
      ? (Number(formatXmr(balance)) * usd).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
      : null

  const syncLabel = sync
    ? 'Syncing ' + Math.round(sync.percent * 100) + '%' + (sync.endHeight ? ' · block ' + sync.height.toLocaleString('en-US') + ' of ' + sync.endHeight.toLocaleString('en-US') : '')
    : null

  const startFields = (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2 text-sm">
        <button type="button" className={startMode === 'date' ? primaryBtn : ghostBtn} onClick={() => setStartMode('date')}>
          Restore from date
        </button>
        <button type="button" className={startMode === 'height' ? primaryBtn : ghostBtn} onClick={() => setStartMode('height')}>
          Restore height
        </button>
      </div>
      {startMode === 'date' ? (
        <label className="mt-3 block text-sm">
          Wallet creation date (optional)
          <input className={fieldClass} type="date" value={restoreDate} max={new Date().toISOString().slice(0, 10)} onChange={e => setRestoreDate(e.target.value)} />
        </label>
      ) : (
        <label className="mt-3 block text-sm">
          Restore height (optional)
          <input className={fieldClass} inputMode="numeric" value={restoreHeight} onChange={e => setRestoreHeight(e.target.value)} />
        </label>
      )}
      <p className="mt-1 text-xs text-[var(--ink-muted)]">Leave empty to start near the current block. An earlier date is safe; it only makes the scan longer.</p>
    </div>
  )

  const passwordFields = (
    <>
      <label className="mt-3 block text-sm">
        Wallet name (optional)
        <input className={fieldClass} value={label} maxLength={40} onChange={e => setLabel(e.target.value)} />
      </label>
      <label className="mt-3 block text-sm">
        Password
        <input className={fieldClass} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
      </label>
      <label className="mt-3 block text-sm">
        Confirm password
        <input className={fieldClass} type="password" autoComplete="new-password" value={passwordConfirm} onChange={e => setPasswordConfirm(e.target.value)} />
      </label>
      <p className="mt-2 text-xs text-[var(--ink-muted)]">The password encrypts the wallet on this device with Argon2id. It cannot recover a lost seed.</p>
    </>
  )

  const nodeFields = (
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
  )

  return (
    <div className="xmr-wallet mx-auto w-full max-w-5xl">
      <section className="xmr-wallet-hero bg-transparent px-5 py-6 text-center sm:px-10">
        <picture>
          <source srcSet="/ass-wallet/logo-512.webp" type="image/webp" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/ass-wallet/logo-512.png"
            alt="Ass Wallet"
            width={512}
            height={512}
            className="mx-auto h-44 w-44 rounded-3xl bg-transparent object-contain shadow-none sm:h-56 sm:w-56"
          />
        </picture>
        <p className="mt-4 text-xs font-semibold tracking-[0.22em] text-[var(--lp-emerald-bright)] uppercase">Non-custodial Monero wallet</p>
        <h1 className="sr-only">Ass Wallet</h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Create, restore, receive, and send Monero in this browser. Scanning, signing, and every output check happen here. The seed, keys, and view key never
          leave this device, and no server builds your transactions.
        </p>
      </section>

      {error ? (
        <p role="alert" className="mt-4 rounded-2xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-100">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-4 rounded-2xl border border-[var(--hairline)] px-4 py-3 text-sm text-[var(--ink)]">
          {notice}
        </p>
      ) : null}
      {nodeError ? (
        <p role="status" data-testid="node-error" className="mt-4 rounded-2xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-50">
          {nodeError}
        </p>
      ) : null}

      {screen === 'boot' ? <p className="mt-8 text-center text-sm text-[var(--ink-muted)]">Opening Ass Wallet…</p> : null}

      {screen === 'welcome' ? (
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <form className={cardClass} onSubmit={onCreate}>
            <h2 className="text-xl font-semibold text-[var(--ink)]">Create wallet</h2>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">A new 25-word seed is generated here. Write it down before you continue.</p>
            <label className="mt-4 block text-sm">
              Seed language
              <select className={fieldClass} value={language} onChange={e => setLanguage(e.target.value)}>
                {languages.map(item => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            {nodeFields}
            {passwordFields}
            <div className="mt-5 flex flex-wrap gap-3">
              <button className={primaryBtn} type="submit" disabled={busy}>
                {busy ? 'Creating…' : 'Create wallet'}
              </button>
              {addingWallet ? (
                <button className={ghostBtn} type="button" onClick={() => { setAddingWallet(false); setScreen('unlock') }}>
                  Back
                </button>
              ) : null}
            </div>
          </form>

          <form className={cardClass} onSubmit={onRestore}>
            <h2 className="text-xl font-semibold text-[var(--ink)]">Restore wallet</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {([['seed', '25-word seed'], ['keys', 'Address + keys'], ['view', 'View-only']] as [RestoreMode, string][]).map(([mode, text]) => (
                <button key={mode} type="button" className={restoreMode === mode ? primaryBtn : ghostBtn} onClick={() => setRestoreMode(mode)}>
                  {text}
                </button>
              ))}
            </div>
            {restoreMode === 'seed' ? (
              <>
                <label className="mt-4 block text-sm">
                  25-word seed
                  <textarea className={fieldClass + ' min-h-24'} value={seedInput} onChange={e => setSeedInput(e.target.value)} autoComplete="off" spellCheck={false} />
                </label>
                <label className="mt-3 block text-sm">
                  Seed offset passphrase (optional)
                  <input className={fieldClass} type="password" value={seedOffset} onChange={e => setSeedOffset(e.target.value)} autoComplete="off" />
                </label>
              </>
            ) : (
              <>
                <p className="mt-3 text-sm text-[var(--ink-muted)]">
                  {restoreMode === 'view' ? 'Watch incoming funds with the primary address and private view key. This cannot spend.' : 'Restore from the primary address, private view key, and private spend key.'}
                </p>
                <label className="mt-3 block text-sm">
                  Primary address
                  <input className={fieldClass} value={viewAddress} onChange={e => setViewAddress(e.target.value)} autoComplete="off" spellCheck={false} />
                </label>
                <label className="mt-3 block text-sm">
                  Private view key
                  <input className={fieldClass} value={viewKey} onChange={e => setViewKey(e.target.value)} autoComplete="off" spellCheck={false} />
                </label>
                {restoreMode === 'keys' ? (
                  <label className="mt-3 block text-sm">
                    Private spend key
                    <input className={fieldClass} value={spendKey} onChange={e => setSpendKey(e.target.value)} autoComplete="off" spellCheck={false} />
                  </label>
                ) : null}
              </>
            )}
            {startFields}
            {passwordFields}
            <button className={primaryBtn + ' mt-5'} type="submit" disabled={busy}>
              {busy ? 'Restoring…' : 'Restore wallet'}
            </button>
          </form>
        </div>
      ) : null}

      {screen === 'backup' ? (
        <section className={cardClass + ' mt-6'}>
          <h2 className="text-xl font-semibold text-[var(--ink)]">Back up your seed</h2>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">Anyone with these words can spend the wallet. Store them offline. They are not saved on a server.</p>
          <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5" data-testid="seed-backup">
            {seedBackup.split(' ').map((word, index) => (
              <li key={word + '-' + index} className="rounded-xl border border-[var(--hairline)] px-2 py-2 text-sm">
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
            className={primaryBtn + ' mt-5'}
            type="button"
            disabled={!seedSaved || !open || busy}
            onClick={() => {
              if (!open) return
              setSeedBackup('')
              void afterOpen(open, nodeError)
            }}
          >
            Continue to wallet
          </button>
        </section>
      ) : null}

      {screen === 'unlock' ? (
        <div className="mx-auto mt-6 grid max-w-md gap-5">
          <form className={cardClass} onSubmit={onUnlock}>
            <h2 className="text-xl font-semibold text-[var(--ink)]">Unlock wallet</h2>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">Your encrypted wallets are stored only in this browser.</p>
            {wallets.length > 1 ? (
              <label className="mt-4 block text-sm">
                Wallet
                <select className={fieldClass} value={unlockId ?? ''} onChange={e => setUnlockId(e.target.value)}>
                  {wallets.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.label} · {item.network}{item.viewOnly ? ' · view-only' : ''}
                    </option>
                  ))}
                </select>
              </label>
            ) : wallets[0] ? (
              <p className="mt-3 text-sm text-[var(--ink)]">{wallets[0].label} · {wallets[0].network}{wallets[0].viewOnly ? ' · view-only' : ''}</p>
            ) : null}
            <label className="mt-4 block text-sm">
              Password
              <input className={fieldClass} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
            </label>
            <div className="mt-5 flex flex-wrap gap-3">
              <button className={primaryBtn} type="submit" disabled={busy}>
                {busy ? 'Unlocking…' : 'Unlock'}
              </button>
              <button
                className={ghostBtn}
                type="button"
                onClick={() => {
                  setAddingWallet(true)
                  setPassword('')
                  setScreen('welcome')
                }}
                disabled={busy}
              >
                Add another wallet
              </button>
            </div>
            {unlockId ? (
              <button className="mt-4 text-xs text-[var(--ink-muted)] underline underline-offset-2" type="button" onClick={() => unlockId && void onRemoveLocked(unlockId)} disabled={busy}>
                Remove this wallet from this browser
              </button>
            ) : null}
          </form>
        </div>
      ) : null}

      {screen === 'wallet' && open ? (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(['overview', 'receive', 'send', 'history', 'swap', 'settings'] as Tab[]).map(id => (
                <button
                  key={id}
                  type="button"
                  className={tab === id ? primaryBtn : ghostBtn}
                  onClick={() => {
                    setTab(id)
                    setPrepared(null)
                  }}
                >
                  {id === 'overview' ? 'Wallet' : id[0].toUpperCase() + id.slice(1)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {wallets.length > 1 ? (
                <select className="min-h-11 rounded-full border border-[var(--hairline)] bg-[var(--lawrence)] px-3 text-sm text-[var(--ink)]" value={open.id} onChange={e => void onSwitchWallet(e.target.value)} aria-label="Switch wallet">
                  {wallets.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              ) : null}
              <button className={ghostBtn} type="button" onClick={() => void lockNow()} disabled={busy}>
                Lock
              </button>
            </div>
          </div>

          {syncLabel ? (
            <div className="mt-4" data-testid="sync-progress">
              <div className="h-2 overflow-hidden rounded-full bg-[var(--lawrence)]">
                <div className="h-full bg-[var(--lp-emerald)] transition-[width]" style={{ width: Math.max(2, Math.round((sync?.percent ?? 0) * 100)) + '%' }} />
              </div>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">{syncLabel}</p>
            </div>
          ) : null}

          {tab === 'overview' ? (
            <section className={cardClass + ' mt-5'} data-testid="wallet-dashboard">
              <p className="text-sm text-[var(--ink-muted)]">
                {open.label} · {open.viewOnly ? 'View-only wallet' : 'Spend wallet'} · {open.network}
              </p>
              <p className="mt-2 text-3xl font-semibold text-[var(--ink)]">{formatXmr(balance)} XMR</p>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">Unlocked: {formatXmr(unlocked)} XMR</p>
              {fiat ? <p className="mt-1 text-sm text-[var(--ink-muted)]">About {fiat}</p> : null}
              {estimateError ? <p className="mt-1 text-sm text-amber-200">{estimateError}</p> : null}
              <div className="mt-4 flex flex-wrap gap-3">
                <button className={ghostBtn} type="button" onClick={() => void onShowEstimate()}>
                  Show estimate
                </button>
                <button className={ghostBtn} type="button" onClick={() => void onSync()} disabled={busy}>
                  {sync ? 'Syncing…' : 'Sync'}
                </button>
                {!open.viewOnly ? (
                  <button className={ghostBtn} type="button" onClick={() => (showSeed ? setShowSeed(false) : void onShowSeed())}>
                    {showSeed ? 'Hide seed' : 'Show seed'}
                  </button>
                ) : null}
                <button className={ghostBtn} type="button" onClick={() => (liveKeys ? setLiveKeys(null) : void onShowKeys())}>
                  {liveKeys ? 'Hide keys' : 'Show keys'}
                </button>
              </div>
              <p className="mt-4 break-all text-sm text-[var(--ink-muted)]">
                Height {height > 0 ? height.toLocaleString('en-US') : '—'}
                {daemonHeight > 0 ? ' of ' + daemonHeight.toLocaleString('en-US') : ''}
              </p>
              <p className="mt-2 break-all font-mono text-xs text-[var(--ink)]">{address}</p>
              {showSeed ? (
                <p className="mt-4 rounded-2xl border border-[var(--hairline)] p-3 text-sm leading-relaxed" data-testid="live-seed">
                  {liveSeed}
                </p>
              ) : null}
              {liveKeys ? (
                <dl className="mt-4 space-y-2 rounded-2xl border border-[var(--hairline)] p-3 text-xs" data-testid="live-keys">
                  <div>
                    <dt className="text-[var(--ink-muted)]">Primary address</dt>
                    <dd className="break-all font-mono">{liveKeys.address}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Private view key</dt>
                    <dd className="break-all font-mono">{liveKeys.viewKey}</dd>
                  </div>
                  {liveKeys.spendKey ? (
                    <div>
                      <dt className="text-[var(--ink-muted)]">Private spend key</dt>
                      <dd className="break-all font-mono">{liveKeys.spendKey}</dd>
                    </div>
                  ) : null}
                  {liveKeys.language ? <p className="text-[var(--ink-muted)]">Seed language: {liveKeys.language}</p> : null}
                </dl>
              ) : null}
            </section>
          ) : null}

          {tab === 'receive' ? (
            <section className={cardClass + ' mt-5'} data-testid="wallet-receive">
              <h2 className="text-xl font-semibold text-[var(--ink)]">Receive</h2>
              <p className="mt-2 text-sm text-[var(--ink-muted)]">Use a fresh subaddress for each payer. The QR encodes a monero: payment request.</p>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-sm">
                    Amount (optional)
                    <input className={fieldClass} value={receiveAmount} onChange={e => setReceiveAmount(e.target.value)} inputMode="decimal" />
                  </label>
                  <label className="mt-3 block text-sm">
                    Description (optional)
                    <input className={fieldClass} value={receiveDescription} maxLength={80} onChange={e => setReceiveDescription(e.target.value)} />
                  </label>
                  <p className="mt-4 break-all font-mono text-xs">{receiveAddress}</p>
                  {selected?.label ? <p className="mt-1 text-xs text-[var(--lp-emerald-bright)]">{selected.label}</p> : null}
                  <p className="mt-2 break-all text-xs text-[var(--ink-muted)]" data-testid="receive-uri">
                    {receiveUri}
                  </p>
                  {qr ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={qr} alt="Monero payment QR" width={240} height={240} className="mt-4 rounded-2xl bg-white p-3" data-testid="receive-qr" />
                  ) : null}
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button className={ghostBtn} type="button" onClick={() => void copyText(receiveAddress)}>
                      Copy address
                    </button>
                    <button className={ghostBtn} type="button" onClick={() => void copyText(receiveUri)}>
                      Copy payment request
                    </button>
                  </div>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ink)]">Subaddresses</h3>
                  <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto pr-1">
                    {subs.map(sub => (
                      <li key={sub.index}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSub(sub.index)
                            setEditLabel(sub.label)
                          }}
                          className={'w-full rounded-2xl border px-3 py-2 text-left text-xs ' + (sub.index === (selected?.index ?? 0) ? 'border-[var(--lp-emerald-bright)]' : 'border-[var(--hairline)]')}
                        >
                          <span className="flex justify-between gap-2">
                            <span className="text-[var(--ink)]">#{sub.index} {sub.label || (sub.index === 0 ? 'Primary address' : 'No label')}</span>
                            <span className="text-[var(--ink-muted)]">{sub.used ? 'used' : 'unused'}</span>
                          </span>
                          <span className="mt-1 block font-mono text-[var(--ink-muted)]">{shortAddress(sub.address)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {selected ? (
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input className={fieldClass} placeholder="Label for #" value={editLabel} onChange={e => setEditLabel(e.target.value)} aria-label="Subaddress label" />
                      <button className={ghostBtn} type="button" onClick={() => void onSaveSubLabel()} disabled={busy}>
                        Save label
                      </button>
                    </div>
                  ) : null}
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input className={fieldClass} placeholder="Label for new subaddress" value={newSubLabel} onChange={e => setNewSubLabel(e.target.value)} aria-label="New subaddress label" />
                    <button className={primaryBtn} type="button" onClick={() => void onNewSubaddress()} disabled={busy}>
                      New subaddress
                    </button>
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {tab === 'send' ? (
            <section className={cardClass + ' mt-5'} data-testid="wallet-send">
              {open.viewOnly ? (
                <p>A view-only wallet cannot send.</p>
              ) : prepared ? (
                <div data-testid="send-review">
                  <h2 className="text-xl font-semibold text-[var(--ink)]">Confirm {prepared.intent.kind === 'sweep' ? 'sweep' : 'send'}</h2>
                  <p className="mt-2 text-sm text-[var(--ink-muted)]">
                    Built and signed in this browser. Every output was checked: only the address below is paid, and all change returns to this wallet.
                  </p>
                  <dl className="mt-4 space-y-3 text-sm">
                    <div>
                      <dt className="text-[var(--ink-muted)]">To</dt>
                      <dd className="break-all font-mono text-xs">{prepared.intent.address}</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--ink-muted)]">{prepared.intent.kind === 'sweep' ? 'Amount swept' : 'Amount'}</dt>
                      <dd>{formatXmr(prepared.verified.paid)} XMR</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--ink-muted)]">Network fee</dt>
                      <dd>{formatXmr(prepared.verified.fee)} XMR</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--ink-muted)]">Change back to this wallet</dt>
                      <dd>{formatXmr(prepared.verified.change)} XMR</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--ink-muted)]">Total leaving your balance</dt>
                      <dd>{formatXmr(prepared.verified.total)} XMR</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--ink-muted)]">Priority</dt>
                      <dd>{prepared.priority}{prepared.verified.txCount > 1 ? ' · ' + prepared.verified.txCount + ' transactions' : ''}</dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-xs text-[var(--lp-emerald-bright)]">✓ Outputs verified</p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button className={primaryBtn} type="button" onClick={() => void onConfirmSend()} disabled={busy}>
                      {busy ? 'Sending…' : 'Confirm and send'}
                    </button>
                    <button className={ghostBtn} type="button" onClick={() => setPrepared(null)} disabled={busy}>
                      Back
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={onReviewSend}>
                  <h2 className="text-xl font-semibold text-[var(--ink)]">Send</h2>
                  {sentHashes.length ? (
                    <p className="mt-2 break-all rounded-2xl border border-[var(--hairline)] p-3 text-xs" data-testid="send-done">
                      Sent. Transaction {sentHashes.length > 1 ? 'ids' : 'id'}: {sentHashes.join(', ')}
                    </p>
                  ) : null}
                  <label className="mt-4 block text-sm">
                    Address or monero: payment request
                    <input
                      className={fieldClass}
                      value={sendAddress}
                      onChange={e => {
                        const value = e.target.value
                        setSendAddress(value)
                        const parsed = parseMoneroUri(value)
                        if (parsed?.amount) setSendAmount(parsed.amount)
                      }}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  {book.length ? (
                    <label className="mt-3 block text-sm">
                      Address book
                      <select className={fieldClass} value="" onChange={e => e.target.value && setSendAddress(e.target.value)}>
                        <option value="">Choose a saved address</option>
                        {book.map(item => (
                          <option key={item.index} value={item.address}>
                            {item.description || shortAddress(item.address)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <label className="mt-3 block text-sm">
                    Amount (XMR)
                    <input className={fieldClass} value={sweep ? '' : sendAmount} onChange={e => setSendAmount(e.target.value)} inputMode="decimal" disabled={sweep} placeholder={sweep ? 'Everything unlocked' : ''} />
                  </label>
                  <label className="mt-3 flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={sweep} onChange={e => setSweep(e.target.checked)} />
                    Sweep all unlocked funds
                  </label>
                  <label className="mt-3 block text-sm">
                    Fee priority
                    <select className={fieldClass} value={priority} onChange={e => setPriority(e.target.value as Priority)}>
                      <option value="unimportant">Unimportant (cheapest)</option>
                      <option value="normal">Normal</option>
                      <option value="elevated">Elevated (faster)</option>
                    </select>
                  </label>
                  <p className="mt-2 text-xs text-[var(--ink-muted)]">Available: {formatXmr(unlocked)} XMR unlocked</p>
                  <button className={primaryBtn + ' mt-5'} type="submit" disabled={busy}>
                    {busy ? 'Building…' : 'Review'}
                  </button>
                </form>
              )}
            </section>
          ) : null}

          {tab === 'history' ? (
            <div className="mt-5 grid gap-5">
              <section className={cardClass}>
                <h2 className="text-xl font-semibold text-[var(--ink)]">History</h2>
                {txs.length === 0 ? <p className="mt-3 text-sm text-[var(--ink-muted)]">No transactions yet.</p> : null}
                <ul className="mt-4 space-y-3">
                  {txs.map(tx => (
                    <li key={tx.hash} className="rounded-2xl border border-[var(--hairline)] px-3 py-3 text-sm">
                      <p>
                        <span className={tx.incoming ? 'text-[var(--lp-emerald-bright)]' : ''}>{tx.incoming ? 'Received' : 'Sent'}</span> {formatXmr(tx.amount)} XMR{' '}
                        {tx.confirmed ? '' : '· pending'}
                        {tx.timestamp ? <span className="text-[var(--ink-muted)]"> · {formatWhen(tx.timestamp)}</span> : null}
                      </p>
                      <p className="mt-1 break-all font-mono text-xs text-[var(--ink-muted)]">{tx.hash}</p>
                      {tx.outgoing && tx.fee ? <p className="mt-1 text-xs text-[var(--ink-muted)]">Fee {formatXmr(tx.fee)} XMR</p> : null}
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                        <input
                          className={fieldClass}
                          placeholder="Add a note"
                          value={noteDrafts[tx.hash] ?? tx.note}
                          onChange={e => setNoteDrafts({ ...noteDrafts, [tx.hash]: e.target.value })}
                          aria-label="Transaction note"
                        />
                        <button className={smallBtn} type="button" onClick={() => void onSaveNote(tx.hash)} disabled={busy}>
                          Save note
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
              <section className={cardClass}>
                <h2 className="text-xl font-semibold text-[var(--ink)]">Address book</h2>
                {book.length === 0 ? <p className="mt-2 text-sm text-[var(--ink-muted)]">No saved addresses.</p> : null}
                <ul className="mt-3 space-y-2">
                  {book.map(item => (
                    <li key={item.index} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--hairline)] px-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block text-[var(--ink)]">{item.description || 'No name'}</span>
                        <span className="block break-all font-mono text-xs text-[var(--ink-muted)]">{item.address}</span>
                      </span>
                      <span className="flex gap-2">
                        <button className={smallBtn} type="button" onClick={() => { setSendAddress(item.address); setTab('send') }}>
                          Send
                        </button>
                        <button className={smallBtn} type="button" onClick={() => void onDeleteBook(item.index)} disabled={busy}>
                          Delete
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
                <form className="mt-4 grid gap-2 sm:grid-cols-[1fr_2fr_auto]" onSubmit={onAddBook}>
                  <input className={fieldClass} placeholder="Name" value={bookName} onChange={e => setBookName(e.target.value)} aria-label="Address book name" />
                  <input className={fieldClass} placeholder="Monero address" value={bookAddress} onChange={e => setBookAddress(e.target.value)} aria-label="Address book address" spellCheck={false} />
                  <button className={ghostBtn} type="submit" disabled={busy}>
                    Add
                  </button>
                </form>
              </section>
            </div>
          ) : null}

          {tab === 'swap' ? (
            <section className={cardClass + ' mt-5'} data-testid="wallet-swap">
              <h2 className="text-xl font-semibold text-[var(--ink)]">Swap</h2>
              <p className="mt-2 text-sm text-[var(--ink-muted)]">
                Swap into or out of this wallet with ass-swap, powered by THORChain and Maya. No account and no KYC. The swap page opens in this tab.
              </p>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-[var(--hairline)] p-4">
                  <h3 className="font-semibold text-[var(--ink)]">Swap into XMR</h3>
                  <p className="mt-2 text-sm text-[var(--ink-muted)]">Choose another coin to swap from, and paste this receiving address as the destination.</p>
                  <p className="mt-3 break-all font-mono text-xs">{receiveAddress}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button className={smallBtn} type="button" onClick={() => void copyText(receiveAddress)}>
                      Copy address
                    </button>
                    <a className={primaryBtn} href="/">
                      Open swap
                    </a>
                  </div>
                </div>
                <div className="rounded-2xl border border-[var(--hairline)] p-4">
                  <h3 className="font-semibold text-[var(--ink)]">Swap out of XMR</h3>
                  <p className="mt-2 text-sm text-[var(--ink-muted)]">
                    Start a swap from XMR. When it shows a deposit address, come back here and send the exact amount from the Send tab. The confirmation screen shows the deposit address, amount, fee, and change before anything is sent.
                  </p>
                  <a className={primaryBtn + ' mt-3'} href="/">
                    Swap from XMR
                  </a>
                </div>
              </div>
            </section>
          ) : null}

          {tab === 'settings' ? (
            <div className="mt-5 grid gap-5">
              <section className={cardClass}>
                <h2 className="text-xl font-semibold text-[var(--ink)]">Remote node</h2>
                <p className="mt-2 text-sm text-[var(--ink-muted)]">
                  The wallet scans the chain in this browser and only asks the node for blocks. Your view key is never sent. Ass Node is the default on the onion site; a clearnet HTTPS page cannot reach an onion node, so it defaults to a public HTTPS node. You can use any clearnet or onion node.
                </p>
                {nodeFields}
                <button className={primaryBtn + ' mt-5'} type="button" onClick={() => void onSync()} disabled={busy}>
                  Use this node and sync
                </button>
              </section>

              <section className={cardClass}>
                <h2 className="text-xl font-semibold text-[var(--ink)]">Wallets on this device</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {wallets.map(item => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--hairline)] px-3 py-2">
                      <span>
                        {item.label} · {item.network}{item.viewOnly ? ' · view-only' : ''}{item.id === open.id ? ' · open' : ''}
                      </span>
                      {item.id !== open.id ? (
                        <button className={smallBtn} type="button" onClick={() => void onSwitchWallet(item.id)} disabled={busy}>
                          Switch
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input className={fieldClass} value={renameDraft} maxLength={40} onChange={e => setRenameDraft(e.target.value)} aria-label="Wallet name" />
                  <button className={ghostBtn} type="button" onClick={() => void onRename()} disabled={busy}>
                    Rename
                  </button>
                </div>
                <button
                  className={ghostBtn + ' mt-3'}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await lockWallet(open)
                      setOpen(null)
                      setAddingWallet(true)
                      setScreen('welcome')
                    })
                  }
                >
                  Add another wallet
                </button>
              </section>

              <section className={cardClass}>
                <h2 className="text-xl font-semibold text-[var(--ink)]">Security</h2>
                <label className="mt-3 block text-sm">
                  Auto-lock after inactivity
                  <select className={fieldClass} value={autoLock} onChange={e => onAutoLock(Number(e.target.value))}>
                    {AUTO_LOCK_CHOICES.map(minutes => (
                      <option key={minutes} value={minutes}>
                        {minutes === 0 ? 'Never' : minutes + ' minutes'}
                      </option>
                    ))}
                  </select>
                </label>
                <form className="mt-3" onSubmit={onChangePassword}>
                  <label className="block text-sm">
                    New password
                    <input className={fieldClass} type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
                  </label>
                  <button className={ghostBtn + ' mt-3'} type="submit" disabled={busy || !newPassword}>
                    Change password
                  </button>
                </form>
                <div className="mt-5 border-t border-[var(--hairline)] pt-4">
                  <h3 className="font-semibold text-[var(--ink)]">Check this wallet&apos;s code</h3>
                  <p className="mt-2 text-sm text-[var(--ink-muted)]">
                    Compares the JavaScript this page loaded, including the Monero engine, with the SHA-256 hashes in the published build manifest. See{' '}
                    <SiteAnchor className="underline underline-offset-2" href="/verify">
                      Verify this build
                    </SiteAnchor>{' '}
                    to rebuild the manifest from source.
                  </p>
                  <button className={ghostBtn + ' mt-3'} type="button" onClick={() => void onCheckBundle()}>
                    Check loaded files
                  </button>
                  {bundleCheck ? <p className="mt-2 break-all text-xs text-[var(--ink)]" data-testid="bundle-check">{bundleCheck}</p> : null}
                </div>
                <div className="mt-5 flex flex-wrap gap-3 border-t border-[var(--hairline)] pt-4">
                  <button className={ghostBtn} type="button" onClick={() => void onRemoveCurrent()} disabled={busy}>
                    Remove this wallet
                  </button>
                  <button className={ghostBtn} type="button" onClick={() => void onWipeAll()} disabled={busy}>
                    Remove all wallets
                  </button>
                </div>
              </section>
            </div>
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
            </option>
          ))}
          <option value="custom">Custom node</option>
        </select>
      </label>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input className={fieldClass} placeholder="https://node.example:18081 or http://….onion:18089" value={customNode} onChange={e => onCustom(e.target.value)} />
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
