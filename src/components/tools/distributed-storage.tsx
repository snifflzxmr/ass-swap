'use client'

import { useEffect, useRef, useState } from 'react'
import { KdfStatus } from '@/components/tools/kdf-status'
import { ToolkitFileButton } from '@/components/tools/toolkit-file-button'
import { ToolkitHow } from '@/components/tools/toolkit-how'
import { argonFailureMessage, type KdfHooks } from '@/lib/tools/argon2-kdf'
import { decodeStoreFragment, encodeStoreFragment, PUBLIC_WEBTORRENT_TRACKERS, rawArchiveChunks, trackersFor } from '@/lib/tools/distributed-store'
import { startDropSession } from '@/lib/tools/drop-session'
import { DEFAULT_NOSTR_RELAYS, DEFAULT_STUN } from '@/lib/tools/nostr-signal'
import { createSafe, unlockSafe } from '@/lib/tools/safe-vault'
import { encodeSeedCapability, newSeedSecret } from '@/lib/tools/seed-capability'
import { configuredSeederInbox, resolveSeederInbox } from '@/lib/tools/seeder-inbox'
import { fetchCiphertext, readTorrentHealth, seedCiphertext, stopTorrentClient, type TorrentHealth } from '@/lib/tools/webtorrent-browser'

type StoreOutcome = 'idle' | 'durable' | 'tab-only'
type LivePhase = 'idle' | 'encrypting' | 'seeding' | 'connecting' | 'connecting-peers' | 'downloading' | 'decrypting'

function download(name: string, bytes: Uint8Array) {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const url = URL.createObjectURL(new Blob([copy], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

function allowedTrackerInput(value: string): boolean {
  return !value || value.startsWith('wss://') || value.startsWith('ws://127.0.0.1') || value.startsWith('ws://localhost')
}

function restoreError(caught: unknown): string {
  const detail = caught instanceof Error ? caught.message : ''
  if (detail.includes('No copy of this file answered') || detail.includes('No seed answered')) {
    return 'No copy of this file answered. It only exists while something is still seeding it. Keep this tab open if you just stored it, or try again later if your Katana anchor should still have it.'
  }
  if (detail.includes('other than vault ciphertext') || detail.includes('returned no file') || detail.includes('had no file')) {
    return 'The download was not a stored vault file. Check the restore link and try again.'
  }
  if (detail.includes('WebTorrent failed to load') || detail.includes('could not start seeding')) {
    return 'This browser could not start the torrent client. Reload the page and try again.'
  }
  if (detail === 'Wrong key' || detail === 'Tampered' || detail === 'Truncated') {
    return 'That passphrase did not unlock this file. Check the passphrase and try again.'
  }
  if (caught instanceof Error) return argonFailureMessage(caught)
  return 'The file could not be restored.'
}

export function DistributedStorage({ passphrase, keyfile }: { passphrase: string; keyfile: Uint8Array | null }) {
  const [enabled, setEnabled] = useState(false)
  const [invite, setInvite] = useState('')
  const [tracker, setTracker] = useState('')
  const [fileName, setFileName] = useState('')
  const [restoreLink, setRestoreLink] = useState('')
  const [restoreInput, setRestoreInput] = useState('')
  const [outcome, setOutcome] = useState<StoreOutcome>('idle')
  const [phase, setPhase] = useState<LivePhase>('idle')
  const [liveStatus, setLiveStatus] = useState('')
  const [health, setHealth] = useState<TorrentHealth | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [opened, setOpened] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [vaultCopy, setVaultCopy] = useState<Uint8Array | null>(null)
  const abort = useRef<AbortController | null>(null)
  const session = useRef<{ close: () => void } | null>(null)
  const inviteRef = useRef('')
  const trackerRef = useRef('')
  const fileNameRef = useRef('')
  const fileBytesRef = useRef<Uint8Array | null>(null)
  const restoreInputRef = useRef('')
  const passphraseRef = useRef(passphrase)
  const keyfileRef = useRef(keyfile)

  useEffect(() => {
    passphraseRef.current = passphrase
    keyfileRef.current = keyfile
  }, [passphrase, keyfile])

  useEffect(() => {
    const parsed = decodeStoreFragment(window.location.hash)
    if (!parsed) return
    setEnabled(true)
    const link = `${window.location.origin}/tools/safe#${encodeStoreFragment(parsed)}`
    restoreInputRef.current = link
    setRestoreInput(link)
    const custom = parsed.trackers.length === 1 && !PUBLIC_WEBTORRENT_TRACKERS.includes(parsed.trackers[0] as (typeof PUBLIC_WEBTORRENT_TRACKERS)[number])
    if (custom) {
      trackerRef.current = parsed.trackers[0]
      setTracker(parsed.trackers[0])
    }
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    setNote('Restore link loaded. Enter the passphrase above, then retrieve.')
  }, [])

  useEffect(() => {
    if (!health) return
    const timer = window.setInterval(() => {
      const next = readTorrentHealth()
      if (next) setHealth(next)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [health])

  useEffect(() => () => {
    session.current?.close()
    void stopTorrentClient()
  }, [])

  const hooks = (): KdfHooks => {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setProgress(0)
    return { signal: controller.signal, onProgress: value => setProgress(value) }
  }

  const storeFile = async () => {
    setError('')
    setOpened('')
    setNote('')
    setOutcome('idle')
    const pass = passphraseRef.current
    const chosen = fileBytesRef.current
    const chosenName = fileNameRef.current
    const trackerUrl = trackerRef.current.trim()
    if (!pass) {
      setError('Enter a passphrase in the vault field above.')
      return
    }
    if (!chosen || !chosenName) {
      setError('Choose a file to store.')
      return
    }
    const inbox = resolveSeederInbox(inviteRef.current)
    if (!inbox) {
      setError(configuredSeederInbox() ? 'The configured seeder inbox is not valid.' : 'Paste the seeder inbox invite.')
      return
    }
    if (!allowedTrackerInput(trackerUrl)) {
      setError('Use a wss:// tracker, or leave the tracker blank for the public trackers.')
      return
    }
    const trackers = trackersFor(trackerUrl)
    setBusy(true)
    try {
      setPhase('encrypting')
      setLiveStatus('Encrypting locally')
      const blob = await createSafe(
        pass,
        keyfileRef.current,
        [{ id: crypto.randomUUID(), kind: 'file', name: chosenName, folder: 'Stored', tags: [], mime: 'application/octet-stream', updatedAt: Date.now(), bytes: chosen }],
        { hooks: hooks() }
      )
      setVaultCopy(blob)
      setPhase('seeding')
      setLiveStatus('Seeding from this tab')
      const seeded = await seedCiphertext(blob, trackers, setHealth)
      setHealth(seeded)
      setPhase('connecting')
      setLiveStatus('Connecting to your Katana anchor')
      const seedSecret = newSeedSecret()
      const sessionId = Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('')
      session.current?.close()
      session.current = startDropSession({
        sessionId: inbox.sessionId,
        seedSecret: inbox.inboxSecret,
        relays: DEFAULT_NOSTR_RELAYS,
        stun: DEFAULT_STUN,
        swarm: false,
        role: 'upload',
        store: true,
        infoHash: seeded.infoHash,
        archive: {
          meta: { name: 'lepseed.bin', type: 'application/octet-stream', size: blob.length },
          chunks: rawArchiveChunks(blob),
          hash: ''
        },
        capability: encodeSeedCapability(sessionId, seedSecret),
        onHealth: () => undefined
      })
      const deadline = Date.now() + 45000
      let anchored = false
      while (Date.now() < deadline) {
        const next = readTorrentHealth()
        if (next) {
          setHealth(next)
          if (next.peers > 0) {
            anchored = true
            break
          }
        }
        await new Promise(resolve => window.setTimeout(resolve, 1000))
      }
      const link = `${window.location.origin}/tools/safe#${encodeStoreFragment({ infoHash: seeded.infoHash, trackers })}`
      setRestoreLink(link)
      if (anchored) {
        setOutcome('durable')
        setLiveStatus('Katana anchor is seeding your file')
        setNote('Copy the restore link. The passphrase is not in the link. Your Katana anchor can keep this file available after you close this tab.')
      } else {
        setOutcome('tab-only')
        setLiveStatus("Couldn't reach your Katana anchor - your file lives only while this tab stays open, so keep the downloaded encrypted copy.")
        setNote('This tab is the only copy that is seeding. Download the encrypted copy now. If you close this tab, the restore link will stop working unless something else is still seeding.')
      }
    } catch (caught) {
      setPhase('idle')
      setLiveStatus('')
      setError(caught instanceof Error ? caught.message : 'The file could not be stored.')
    } finally {
      setBusy(false)
      setPhase(current => (current === 'encrypting' || current === 'seeding' || current === 'connecting' ? 'idle' : current))
      abort.current = null
    }
  }

  const restoreFile = async () => {
    setError('')
    setOpened('')
    setNote('')
    const restoreValue = restoreInputRef.current
    const hash = restoreValue.includes('#') ? restoreValue.slice(restoreValue.indexOf('#')) : restoreValue
    const parsed = decodeStoreFragment(hash)
    if (!parsed) {
      setError('That restore link is not a torrent storage link.')
      return
    }
    const pass = passphraseRef.current
    if (!pass) {
      setError('Enter the passphrase in the vault field above.')
      return
    }
    const trackers = parsed.trackers.length ? parsed.trackers : trackersFor(trackerRef.current)
    setBusy(true)
    try {
      setPhase('connecting-peers')
      setLiveStatus('Connecting to peers')
      const blob = await fetchCiphertext(parsed.infoHash, trackers, next => {
        setHealth(next)
        if (next.progress > 0 && next.progress < 1) {
          setPhase('downloading')
          setLiveStatus('Downloading')
        } else if (next.peers > 0) {
          setPhase('downloading')
          setLiveStatus('Downloading')
        }
      })
      if (blob.length < 8 || new TextDecoder().decode(blob.subarray(0, 8)) !== 'LEPVAULT') {
        throw new Error('The swarm returned something other than vault ciphertext.')
      }
      setPhase('decrypting')
      setLiveStatus('Decrypting')
      const openedVault = await unlockSafe(blob, pass, keyfileRef.current, hooks())
      const item = openedVault.items[0]
      if (!item) throw new Error('The vault had no file.')
      setOpened(`${item.name} (${item.bytes.length} bytes)`)
      download(item.name, item.bytes)
      setLiveStatus('Restored. The file was decrypted in this browser.')
      setNote('The passphrase and keys stayed in this browser.')
    } catch (caught) {
      setLiveStatus('')
      setError(restoreError(caught))
    } finally {
      setBusy(false)
      setPhase('idle')
      abort.current = null
    }
  }

  const kdfBusy = busy && (phase === 'encrypting' || phase === 'decrypting')
  const kdfLabel = phase === 'decrypting' ? 'Decrypting' : 'Encrypting locally'

  return (
    <div className="space-y-4">
      <ToolkitHow
        summary={
          <>
            <p>This is torrent-powered encrypted storage. Your browser encrypts the file, then seeds that encrypted copy. Your home node, the Katana anchor, keeps a copy so the file can survive after this tab closes. No seeder invite is needed to store.</p>
            <p>The restore link never contains the passphrase. The file only exists while something is seeding it. If nothing is seeding, the file is gone. Keep the downloaded encrypted copy as a safety net.</p>
          </>
        }
        details={
          <>
            <p>The vault file is sealed with Argon2id and XChaCha20-Poly1305 before anything is published. WebTorrent peers and trackers see the infohash and ciphertext. They do not receive the passphrase, the vault key, or a Monero seed.</p>
            <p>The restore link carries the infohash and the tracker list in the URL fragment. The fragment is not sent to this website. The link does not contain the key. Anyone with the link can fetch the ciphertext and still cannot open it without the passphrase.</p>
            <p>By default, peer discovery uses public wss WebTorrent trackers. Those trackers see the infohash and the address that announces it. This client does not use the DHT. Content stays encrypted. A self-hosted wss tracker can be entered instead. This site does not proxy tracker or peer requests, so it does not receive the visitor IP for them.</p>
            <p>A browser WebTorrent peer speaks WebRTC. A classic BitTorrent client does not. The Katana WebTorrent anchor can seed to browsers. The optional qBittorrent mirror is a separate classic-client copy of the same ciphertext. A browser restore does not download from that classic copy.</p>
          </>
        }
      />

      <div className="bg-modal space-y-4 rounded-2xl border p-4">
        <h2 className="text-txt-high-contrast text-base font-semibold">Torrent-powered / distributed storage</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
          Store my own encrypted file with WebTorrent seeding
        </label>
        <p className="text-sm">Off unless you turn it on. This publishes an encrypted copy of a file you chose. It does not seed anyone else’s files.</p>
        {enabled ? (
          <div className="space-y-6">
            <section className="space-y-3">
              <h3 className="text-txt-high-contrast text-sm font-semibold">Store a file</h3>
              <ol className="space-y-4">
                <li className="space-y-2">
                  <p className="text-sm font-medium">1. Pick a file</p>
                  <p className="text-sm">Choose the file you want to keep. It stays on this device until you press Store.</p>
                  <ToolkitFileButton
                    label="Choose file to store"
                    onFiles={async files => {
                      const file = files?.[0]
                      if (!file) return
                      const bytes = new Uint8Array(await file.arrayBuffer())
                      fileNameRef.current = file.name
                      fileBytesRef.current = bytes
                      setFileName(file.name)
                    }}
                  />
                  {fileName ? <p className="text-sm">Selected: {fileName}</p> : null}
                </li>
                <li className="space-y-2">
                  <p className="text-sm font-medium">2. Set a passphrase</p>
                  <p className="text-sm">Use the passphrase field at the top of this page. That passphrase locks the file. The restore link never includes it.</p>
                </li>
                <li className="space-y-2">
                  <p className="text-sm font-medium">3. Store</p>
                  <p className="text-sm">This encrypts the file in your browser, then starts seeding the encrypted copy.</p>
                  {configuredSeederInbox() ? null : (
                    <input value={invite} onChange={event => { inviteRef.current = event.target.value; setInvite(event.target.value) }} placeholder="Seeder inbox invite" spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-xs outline-none" />
                  )}
                  <input value={tracker} onChange={event => { trackerRef.current = event.target.value; setTracker(event.target.value) }} placeholder="Optional self-hosted tracker, wss://…" spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-xs outline-none" />
                  <p className="text-sm">Leave the tracker blank to use public WebTorrent trackers. Those trackers see a file fingerprint and who announces it. The file itself stays encrypted.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy} className="bg-green-default rounded-full px-4 py-2 text-sm font-semibold text-black disabled:opacity-60" onClick={() => void storeFile()}>
                      Store
                    </button>
                    {vaultCopy ? (
                      <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => download('stored.lepvault', vaultCopy)}>
                        Download encrypted copy
                      </button>
                    ) : null}
                  </div>
                </li>
              </ol>
            </section>

            {liveStatus ? (
              <p role="status" className="text-sm font-medium">
                {liveStatus}
              </p>
            ) : null}

            {outcome === 'durable' ? (
              <div className="space-y-2 rounded-2xl border border-green-default p-4">
                <p className="text-sm font-semibold">Durable: your Katana anchor has this file</p>
                <p className="text-sm">Katana anchor is seeding your file. You can close this tab later. The file stays available while the anchor keeps seeding.</p>
              </div>
            ) : null}

            {outcome === 'tab-only' ? (
              <div className="space-y-2 rounded-2xl border p-4">
                <p className="text-sm font-semibold">Only live in this tab</p>
                <p className="text-sm">Couldn&apos;t reach your Katana anchor - your file lives only while this tab stays open, so keep the downloaded encrypted copy.</p>
              </div>
            ) : null}

            {health ? (
              <p className="text-sm">
                {health.seeding ? 'This tab is seeding.' : 'This tab is downloading.'} Connected computers: {health.peers}.
              </p>
            ) : null}

            {restoreLink ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Restore link</p>
                <p className="break-all font-mono text-xs">{restoreLink}</p>
                <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void navigator.clipboard.writeText(restoreLink)}>
                  Copy restore link
                </button>
              </div>
            ) : null}

            <section className="space-y-3">
              <h3 className="text-txt-high-contrast text-sm font-semibold">Restore a file</h3>
              <ol className="space-y-4">
                <li className="space-y-2">
                  <p className="text-sm font-medium">1. Paste the restore link</p>
                  <p className="text-sm">This link finds the encrypted copy. It does not unlock the file.</p>
                  <input value={restoreInput} onChange={event => { restoreInputRef.current = event.target.value; setRestoreInput(event.target.value) }} placeholder="Restore link" spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-xs outline-none" />
                </li>
                <li className="space-y-2">
                  <p className="text-sm font-medium">2. Enter the passphrase</p>
                  <p className="text-sm">Use the same passphrase from the vault field at the top of this page.</p>
                </li>
                <li className="space-y-2">
                  <p className="text-sm font-medium">3. Retrieve</p>
                  <p className="text-sm">This finds a computer that is still seeding the file, downloads the encrypted copy, and unlocks it here.</p>
                  <button type="button" disabled={busy} className="rounded-full border px-4 py-2 text-sm" onClick={() => void restoreFile()}>
                    Retrieve
                  </button>
                </li>
              </ol>
            </section>

            {opened ? <p className="text-sm">Restored {opened}</p> : null}
            {note ? <p className="text-sm">{note}</p> : null}
            {error ? <p className="text-sm">{error}</p> : null}
          </div>
        ) : null}
        <KdfStatus busy={kdfBusy} progress={progress} label={kdfLabel} onCancel={() => abort.current?.abort()} />
      </div>
    </div>
  )
}
