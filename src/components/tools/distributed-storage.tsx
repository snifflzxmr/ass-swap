'use client'

import { useEffect, useRef, useState } from 'react'
import { KdfStatus } from '@/components/tools/kdf-status'
import { ToolkitFileButton } from '@/components/tools/toolkit-file-button'
import { ToolkitHow } from '@/components/tools/toolkit-how'
import { argonFailureMessage, type KdfHooks } from '@/lib/tools/argon2-kdf'
import { rawCid } from '@/lib/tools/cid'
import { decodeStoreFragment, encodeStoreFragment, fetchPinnedCiphertext, rawArchiveChunks } from '@/lib/tools/distributed-store'
import { startDropSession } from '@/lib/tools/drop-session'
import { DEFAULT_NOSTR_RELAYS, DEFAULT_STUN } from '@/lib/tools/nostr-signal'
import { createSafe, unlockSafe } from '@/lib/tools/safe-vault'
import { decodeInboxCapability, encodeSeedCapability, newSeedSecret } from '@/lib/tools/seed-capability'
import { fetchCiphertext, readTorrentHealth, seedCiphertext, stopTorrentClient, type TorrentHealth } from '@/lib/tools/webtorrent-browser'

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

function publicGateway(url: string): boolean {
  return /ipfs\.io|dweb\.link|cloudflare-ipfs|gateway\.pinata|w3s\.link|nftstorage\.link/i.test(url)
}

export function DistributedStorage({ passphrase, keyfile }: { passphrase: string; keyfile: Uint8Array | null }) {
  const [enabled, setEnabled] = useState(false)
  const [invite, setInvite] = useState('')
  const [gateway, setGateway] = useState('')
  const [tracker, setTracker] = useState('')
  const [fileName, setFileName] = useState('')
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null)
  const [restoreLink, setRestoreLink] = useState('')
  const [restoreInput, setRestoreInput] = useState('')
  const [pinStatus, setPinStatus] = useState('Not pinned')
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
  const gatewayRef = useRef('')
  const trackerRef = useRef('')
  const fileNameRef = useRef('')
  const fileBytesRef = useRef<Uint8Array | null>(null)
  const restoreInputRef = useRef('')
  const passphraseRef = useRef(passphrase)
  const keyfileRef = useRef(keyfile)
  passphraseRef.current = passphrase
  keyfileRef.current = keyfile

  useEffect(() => {
    const parsed = decodeStoreFragment(window.location.hash)
    if (!parsed) return
    setEnabled(true)
    const link = `${window.location.origin}/tools/safe#${encodeStoreFragment(parsed)}`
    restoreInputRef.current = link
    setRestoreInput(link)
    if (parsed.gateway) {
      gatewayRef.current = parsed.gateway
      setGateway(parsed.gateway)
    }
    if (parsed.tracker) {
      trackerRef.current = parsed.tracker
      setTracker(parsed.tracker)
    }
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    setNote('Restore link loaded. Enter the passphrase, then retrieve and decrypt.')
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
    const pass = passphraseRef.current
    const chosen = fileBytesRef.current
    const chosenName = fileNameRef.current
    const gatewayUrl = gatewayRef.current
    const trackerUrl = trackerRef.current
    if (!pass) {
      setError('Enter a passphrase.')
      return
    }
    if (!chosen || !chosenName) {
      setError('Choose a file to store.')
      return
    }
    const inbox = decodeInboxCapability(inviteRef.current)
    if (!inbox) {
      setError('Paste the seeder inbox invite.')
      return
    }
    if (!gatewayUrl.startsWith('https://') && !gatewayUrl.startsWith('http://127.0.0.1') && !gatewayUrl.startsWith('http://localhost')) {
      setError('Enter the self-hosted gateway URL.')
      return
    }
    if (!trackerUrl.startsWith('wss://') && !trackerUrl.startsWith('ws://127.0.0.1') && !trackerUrl.startsWith('ws://localhost')) {
      setError('Enter the self-hosted tracker URL.')
      return
    }
    try {
      const blob = await createSafe(
        pass,
        keyfileRef.current,
        [{ id: crypto.randomUUID(), kind: 'file', name: chosenName, folder: 'Stored', tags: [], mime: 'application/octet-stream', updatedAt: Date.now(), bytes: chosen }],
        { hooks: hooks() }
      )
      setVaultCopy(blob)
      const cid = rawCid(blob)
      setPinStatus('Waiting for the Katana pin')
      const seeded = await seedCiphertext(blob, trackerUrl, setHealth)
      setHealth(seeded)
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
      const deadline = Date.now() + 30000
      let pinned = false
      while (Date.now() < deadline) {
        try {
          const fetched = await fetchPinnedCiphertext(gatewayUrl, cid)
          if (rawCid(fetched) === cid) {
            pinned = true
            break
          }
        } catch {
          // The pin is not readable yet.
        }
        await new Promise(resolve => window.setTimeout(resolve, 1000))
      }
      setPinStatus(pinned ? 'Pinned on the anchor' : 'Pin not confirmed')
      const link = `${window.location.origin}/tools/safe#${encodeStoreFragment({ cid, gateway: gatewayUrl, infoHash: seeded.infoHash, tracker: trackerUrl })}`
      setRestoreLink(link)
      setNote(
        pinned
          ? 'Ciphertext is pinned and this tab is seeding it. Copy the restore link. The passphrase is not in the link.'
          : 'This tab is seeding, but the gateway did not return the CID yet. Keep the local vault file. The Katana pin is the anchor.'
      )
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The file could not be stored.')
    } finally {
      setBusy(false)
      abort.current = null
    }
  }

  const restoreFile = async () => {
    setError('')
    setOpened('')
    const restoreValue = restoreInputRef.current
    const hash = restoreValue.includes('#') ? restoreValue.slice(restoreValue.indexOf('#')) : restoreValue
    const parsed = decodeStoreFragment(hash)
    if (!parsed) {
      setError('That restore link is not a distributed-storage link.')
      return
    }
    const pass = passphraseRef.current
    if (!pass) {
      setError('Enter the passphrase.')
      return
    }
    const gatewayUrl = parsed.gateway || gatewayRef.current
    const trackerUrl = parsed.tracker || trackerRef.current
    try {
      let blob: Uint8Array | null = null
      if (gatewayUrl) {
        try {
          blob = await fetchPinnedCiphertext(gatewayUrl, parsed.cid)
          setPinStatus('Fetched from the pinned gateway')
        } catch {
          setPinStatus('Gateway fetch failed')
        }
      }
      if (!blob && parsed.infoHash) {
        blob = await fetchCiphertext(parsed.infoHash, trackerUrl, setHealth)
        setPinStatus('Fetched from WebTorrent peers')
      }
      if (!blob) throw new Error('No pin or seed returned the ciphertext.')
      if (rawCid(blob) !== parsed.cid) throw new Error('The fetched bytes do not match the CID.')
      const openedVault = await unlockSafe(blob, pass, keyfileRef.current, hooks())
      const item = openedVault.items[0]
      if (!item) throw new Error('The vault had no file.')
      setOpened(`${item.name} (${item.bytes.length} bytes)`)
      download(item.name, item.bytes)
      setNote('Decrypted locally. The passphrase and keys stayed in this browser.')
    } catch (caught) {
      setError(caught instanceof Error ? argonFailureMessage(caught) : 'The file could not be restored.')
    } finally {
      setBusy(false)
      abort.current = null
    }
  }

  return (
    <div className="space-y-4">
      <ToolkitHow
        summary={
          <>
            <p>Distributed storage keeps an encrypted file available after you close this tab. The browser encrypts the file first. The Katana community node then pins that ciphertext on IPFS. That pin is the durable copy. While this tab is open, the browser also seeds the same ciphertext to other browsers over WebTorrent.</p>
            <p>The file stays retrievable only while a pin or a seed still holds it. If the Katana pin is removed and no peer is seeding, the file is gone. Keep the downloadable encrypted copy as a safety net.</p>
          </>
        }
        details={
          <>
            <p>The vault file is sealed with Argon2id and XChaCha20-Poly1305 before anything is published. The CID is the SHA-256 of that ciphertext, encoded as a CIDv1 raw block. IPFS, the gateway, the tracker, and WebTorrent peers see the CID, the infohash, and ciphertext. They do not receive the passphrase, the vault key, or a Monero seed.</p>
            <p>The restore link carries the CID, and optionally the gateway, infohash, and tracker, in the URL fragment. The fragment is not sent to this website. The link does not contain the key. Anyone with the link can fetch the ciphertext and still cannot open it without the passphrase.</p>
            <p>Unpinned IPFS blocks are garbage-collected. A public gateway or the public IPFS DHT can see the CID and the address that requests it. Prefer the self-hosted gateway and tracker on the Katana. A public WebTorrent tracker can see the infohash. This site does not proxy those requests, so it does not receive the visitor IP for them.</p>
            <p>A browser WebTorrent peer speaks WebRTC. A classic BitTorrent client does not. The Katana WebTorrent anchor can seed to browsers. The optional qBittorrent mirror is a separate classic-client copy of ciphertext and does not replace the IPFS pin.</p>
          </>
        }
      />

      <div className="bg-modal space-y-3 rounded-2xl border p-4">
        <h2 className="text-txt-high-contrast text-base font-semibold">Torrent-powered / distributed storage</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
          Store my own encrypted file with a Katana pin and live seeding
        </label>
        <p className="text-sm">Off unless you turn it on. This publishes ciphertext for a file you chose. It does not seed anyone else’s files.</p>
        {enabled ? (
          <div className="space-y-3">
            <input value={invite} onChange={event => { inviteRef.current = event.target.value; setInvite(event.target.value) }} placeholder="Seeder inbox invite" spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-xs outline-none" />
            <input value={gateway} onChange={event => { gatewayRef.current = event.target.value; setGateway(event.target.value) }} placeholder="Self-hosted IPFS gateway, https://…" spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-xs outline-none" />
            <input value={tracker} onChange={event => { trackerRef.current = event.target.value; setTracker(event.target.value) }} placeholder="Self-hosted tracker, wss://…" spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-xs outline-none" />
            {publicGateway(gateway) ? <p className="text-sm">This gateway is public. It and the IPFS DHT can see the CID and who requests it. The content stays encrypted.</p> : null}
            <ToolkitFileButton
              label="Choose file to store"
              onFiles={async files => {
                const file = files?.[0]
                if (!file) return
                const bytes = new Uint8Array(await file.arrayBuffer())
                fileNameRef.current = file.name
                fileBytesRef.current = bytes
                setFileName(file.name)
                setFileBytes(bytes)
              }}
            />
            {fileName ? <p className="text-sm">Selected: {fileName}</p> : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} className="bg-green-default rounded-full px-4 py-2 text-sm font-semibold text-black disabled:opacity-60" onClick={() => void storeFile()}>
                Encrypt, pin, and seed
              </button>
              {vaultCopy ? (
                <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => download('stored.lepvault', vaultCopy)}>
                  Download encrypted copy
                </button>
              ) : null}
            </div>
            <p className="text-sm">Pin: {pinStatus}</p>
            <p className="text-sm">Live peers: {health ? health.peers : 0}. Seeding: {health?.seeding ? 'yes' : 'no'}.</p>
            {restoreLink ? (
              <div className="space-y-2">
                <p className="break-all font-mono text-xs">{restoreLink}</p>
                <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void navigator.clipboard.writeText(restoreLink)}>
                  Copy restore link
                </button>
              </div>
            ) : null}
            <input value={restoreInput} onChange={event => { restoreInputRef.current = event.target.value; setRestoreInput(event.target.value) }} placeholder="Restore link" spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-xs outline-none" />
            <button type="button" disabled={busy} className="rounded-full border px-4 py-2 text-sm" onClick={() => void restoreFile()}>
              Retrieve and decrypt
            </button>
            {opened ? <p className="text-sm">Restored {opened}</p> : null}
            {note ? <p className="text-sm">{note}</p> : null}
            {error ? <p className="text-sm">{error}</p> : null}
          </div>
        ) : null}
        <KdfStatus busy={busy} progress={progress} label="Deriving the vault key" onCancel={() => abort.current?.abort()} />
      </div>
    </div>
  )
}
