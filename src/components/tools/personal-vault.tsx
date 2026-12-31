'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useRef, useState } from 'react'
import { KdfStatus } from '@/components/tools/kdf-status'

const DistributedStorage = dynamic(() => import('@/components/tools/distributed-storage').then(mod => mod.DistributedStorage), { ssr: false })
import { ToolkitFileButton } from '@/components/tools/toolkit-file-button'
import { ToolkitHow } from '@/components/tools/toolkit-how'
import { ToolkitNotice } from '@/components/tools/toolkit-notice'
import { argonFailureMessage, type KdfHooks } from '@/lib/tools/argon2-kdf'
import { bytesToHex, hexToBytes } from '@/lib/tools/bytes'
import { decodeDropFragment, encodeDropFragment, newDropSecret } from '@/lib/tools/drop-crypto'
import { archiveFromBytes, newSessionId, startDropSession } from '@/lib/tools/drop-session'
import { DEFAULT_NOSTR_RELAYS, DEFAULT_STUN } from '@/lib/tools/nostr-signal'
import { encodeSeedCapability, newSeedSecret } from '@/lib/tools/seed-capability'
import { configuredSeederInbox, resolveSeederInbox } from '@/lib/tools/seeder-inbox'
import { scorePassphrase } from '@/lib/tools/passphrase'
import {
  createSafe,
  exportSharePublic,
  exportShareSecret,
  generateShareKeys,
  inspectSafe,
  loadDeviceVault,
  openSharedItem,
  saveDeviceVault,
  shareItem,
  unlockSafe,
  validateMoneroSeed,
  wipeDeviceVault,
  type SafeItem,
  type SafeItemHealth,
  type SafeItemKind,
  type ShareKeypair
} from '@/lib/tools/safe-vault'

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

export function PersonalVault() {
  const [passphrase, setPassphrase] = useState('')
  const [nextPass, setNextPass] = useState('')
  const [keyfile, setKeyfile] = useState<Uint8Array | null>(null)
  const [items, setItems] = useState<SafeItem[]>([])
  const [unlocked, setUnlocked] = useState(false)
  const [query, setQuery] = useState('')
  const [folder, setFolder] = useState('Inbox')
  const [status, setStatus] = useState('Locked')
  const [error, setError] = useState('')
  const [health, setHealth] = useState('')
  const [reveal, setReveal] = useState<Record<string, boolean>>({})
  const [preview, setPreview] = useState<{ url: string; mime: string } | null>(null)
  const [itemHealth, setItemHealth] = useState<SafeItemHealth[]>([])
  const [shareKeys, setShareKeys] = useState<ShareKeypair | null>(null)
  const [recipientPublic, setRecipientPublic] = useState('')
  const [shareSecret, setShareSecret] = useState('')
  const [openedShare, setOpenedShare] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [kdfLabel, setKdfLabel] = useState('Deriving the vault key')
  const abort = useRef<AbortController | null>(null)
  const idle = useRef<number | null>(null)
  const backupSession = useRef<ReturnType<typeof startDropSession> | null>(null)
  const [backupOn, setBackupOn] = useState(false)
  const [seederInvite, setSeederInvite] = useState('')
  const [restoreLink, setRestoreLink] = useState('')
  const [backupNote, setBackupNote] = useState('')
  const [pendingRestore, setPendingRestore] = useState<Uint8Array | null>(null)
  const backupBlob = useRef<Uint8Array | null>(null)
  const backupRecord = useRef<{ sessionId: string; secret: string; seed: string; invite: string } | null>(null)
  const score = scorePassphrase(passphrase)

  const lock = () => {
    setItems([])
    setItemHealth([])
    setUnlocked(false)
    setPreview(null)
    setReveal({})
    setOpenedShare('')
    setStatus('Locked')
  }

  useEffect(() => {
    const bump = () => {
      if (idle.current) window.clearTimeout(idle.current)
      idle.current = window.setTimeout(() => lock(), 5 * 60 * 1000)
    }
    const hide = () => {
      if (document.hidden) lock()
    }
    window.addEventListener('pointerdown', bump)
    window.addEventListener('keydown', bump)
    document.addEventListener('visibilitychange', hide)
    bump()
    const restoreFromHash = () => {
      const fragment = decodeDropFragment(window.location.hash)
      if (!fragment) return
      setBackupNote('Fetching the encrypted vault backup. Enter the vault passphrase after it arrives.')
      startDropSession({
        sessionId: fragment.sessionId,
        secret: fragment.secret,
        seedSecret: fragment.seedSecret,
        relays: DEFAULT_NOSTR_RELAYS,
        stun: DEFAULT_STUN,
        swarm: false,
        role: 'receive',
        onHealth: () => undefined,
        onComplete: file => {
          setPendingRestore(file.bytes)
          setBackupNote('Encrypted vault backup downloaded. Enter the vault passphrase and open it.')
        }
      })
    }
    restoreFromHash()
    window.addEventListener('hashchange', restoreFromHash)
    return () => {
      window.removeEventListener('pointerdown', bump)
      window.removeEventListener('keydown', bump)
      window.removeEventListener('hashchange', restoreFromHash)
      document.removeEventListener('visibilitychange', hide)
      if (idle.current) window.clearTimeout(idle.current)
      lock()
    }
  }, [])

  useEffect(() => {
    if (!backupOn || !unlocked) return
    const timer = window.setInterval(() => {
      const record = backupRecord.current
      const blob = backupBlob.current
      if (!record || !blob) return
      void uploadBackup(blob, record).catch(() => undefined)
    }, 6 * 60 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [backupOn, unlocked])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter(item => {
      const hay = `${item.name} ${item.folder} ${item.tags.join(' ')} ${item.kind}`.toLowerCase()
      return !q || hay.includes(q)
    })
  }, [items, query])

  const hooks = (): KdfHooks => {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setProgress(0)
    setError('')
    return {
      signal: controller.signal,
      onProgress: value => setProgress(value)
    }
  }

  const finish = () => {
    setBusy(false)
    abort.current = null
  }

  const uploadBackup = async (blob: Uint8Array, record: { sessionId: string; secret: string; seed: string; invite: string }) => {
    const inbox = resolveSeederInbox(record.invite)
    if (!inbox) throw new Error(configuredSeederInbox() ? 'The configured seeder inbox is not valid.' : 'Paste the seeder inbox invite.')
    const secret = hexToBytes(record.secret)
    const seed = hexToBytes(record.seed)
    if (!secret || !seed) throw new Error('The saved backup record is incomplete.')
    const archive = await archiveFromBytes('vault.lepvault', blob, secret)
    backupSession.current?.close()
    backupSession.current = startDropSession({
      sessionId: inbox.sessionId,
      seedSecret: inbox.inboxSecret,
      relays: DEFAULT_NOSTR_RELAYS,
      stun: DEFAULT_STUN,
      swarm: false,
      role: 'upload',
      archive,
      capability: encodeSeedCapability(record.sessionId, seed),
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      onHealth: () => undefined
    })
  }

  const enableBackup = async () => {
    if (!unlocked) {
      setError('Unlock the vault before turning backup on.')
      return
    }
    setError('')
    try {
      const blob = await persist(items)
      if (!blob) return
      const record = {
        sessionId: newSessionId(),
        secret: bytesToHex(newDropSecret()),
        seed: bytesToHex(newSeedSecret()),
        invite: configuredSeederInbox() || seederInvite.trim()
      }
      await uploadBackup(blob, record)
      backupRecord.current = record
      backupBlob.current = blob
      const restoreSecret = hexToBytes(record.secret)
      if (!restoreSecret) throw new Error('The backup key could not be stored.')
      const restoreSeed = hexToBytes(record.seed)
      if (!restoreSeed) throw new Error('The backup seed capability could not be stored.')
      const link = `${window.location.origin}/tools/safe#${encodeDropFragment(record.sessionId, restoreSecret, restoreSeed)}`
      setRestoreLink(link)
      setBackupOn(true)
      setBackupNote('Encrypted vault backup is uploading to the seeder. The passphrase and keys stay in this browser.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The backup could not start.')
    }
  }

  const removeBackup = () => {
    const record = backupRecord.current
    backupRecord.current = null
    backupBlob.current = null
    setBackupOn(false)
    setRestoreLink('')
    backupSession.current?.close()
    if (!record) {
      setBackupNote('Backup is off.')
      return
    }
    const inbox = resolveSeederInbox(record.invite)
    if (inbox) {
      startDropSession({
        sessionId: inbox.sessionId,
        seedSecret: inbox.inboxSecret,
        relays: DEFAULT_NOSTR_RELAYS,
        stun: DEFAULT_STUN,
        swarm: false,
        role: 'upload',
        forget: true,
        capability: encodeSeedCapability(record.sessionId, hexToBytes(record.seed) ?? new Uint8Array()),
        onHealth: () => undefined
      })
    }
    setBackupNote('Backup removed from this browser. The seeder deletes its copy when it receives the removal.')
  }

  const persist = async (next: SafeItem[], pass = passphrase) => {
    if (!pass) {
      setError('Enter a passphrase.')
      return null
    }
    setKdfLabel('Deriving the vault key')
    try {
      const blob = await createSafe(pass, keyfile, next, { hooks: hooks() })
      setItems(next)
      setItemHealth(next.map(item => ({ id: item.id, name: item.name, status: 'Healthy' as const })))
      setUnlocked(true)
      setStatus('Unlocked')
      return blob
    } catch (caught) {
      setError(argonFailureMessage(caught))
      return null
    } finally {
      finish()
    }
  }

  const unlockBytes = async (blob: Uint8Array) => {
    setError('')
    const inspected = inspectSafe(blob)
    setHealth(`${inspected.format} v${inspected.version}, Argon2id m=${inspected.memoryKiB} t=${inspected.time}${inspected.weak ? ', re-key recommended' : ''}`)
    setKdfLabel('Unlocking the vault')
    try {
      const opened = await unlockSafe(blob, passphrase, keyfile, hooks())
      setItems(opened.items)
      setItemHealth(opened.health.itemHealth)
      setUnlocked(true)
      const damaged = opened.health.itemHealth.filter(row => row.status === 'Corrupted').length
      setStatus(damaged ? `Opened ${opened.items.length} items. ${damaged} corrupted.` : `Healthy. ${opened.items.length} items.`)
      setHealth(`${opened.health.format} v${opened.health.version}, ${opened.health.items} items, ${opened.health.status}`)
    } catch (caught) {
      setError(argonFailureMessage(caught))
    } finally {
      finish()
    }
  }

  const addFiles = async (files: FileList | null, kind: SafeItemKind) => {
    if (!files || !unlocked) return
    const next = [...items]
    for (const file of Array.from(files)) {
      next.push({
        id: crypto.randomUUID(),
        kind,
        name: file.name,
        folder,
        tags: [],
        mime: file.type || 'application/octet-stream',
        updatedAt: Date.now(),
        bytes: new Uint8Array(await file.arrayBuffer())
      })
    }
    await persist(next)
  }

  const addNote = async (text: string) => {
    if (!unlocked || !text.trim()) return
    await persist([
      ...items,
      {
        id: crypto.randomUUID(),
        kind: 'note',
        name: text.trim().slice(0, 40),
        folder,
        tags: [],
        mime: 'text/plain',
        updatedAt: Date.now(),
        bytes: new TextEncoder().encode(text)
      }
    ])
  }

  const addSecret = async (seed: string, address: string, notes: string) => {
    const problem = seed ? validateMoneroSeed(seed) : null
    if (problem) {
      setError(problem)
      return
    }
    await persist([
      ...items,
      {
        id: crypto.randomUUID(),
        kind: 'secret',
        name: address ? `Secret ${address.slice(0, 8)}` : 'Crypto secret',
        folder,
        tags: ['secret'],
        mime: 'application/json',
        updatedAt: Date.now(),
        bytes: new Uint8Array(),
        secret: { seed, address, notes }
      }
    ])
  }

  const copySecret = async (value: string) => {
    await navigator.clipboard.writeText(value)
    window.setTimeout(() => {
      void navigator.clipboard.writeText('')
    }, 20000)
  }

  return (
    <div className="space-y-6">
      <ToolkitNotice>
        <p>
          <strong className="text-txt-high-contrast">This site never asks for a seed.</strong> This vault is only for your own safekeeping. Secrets stay in this tab. The local vault uploads nothing. Distributed storage is a separate opt-in and publishes ciphertext only.
        </p>
        <p>
          Quantum-resistant here means the vault file uses a 256-bit symmetric key from Argon2id and XChaCha20-Poly1305. That layer is not broken by known quantum attacks. Sharing to another person’s key, and the drop handshake, use ML-KEM-768 with X25519 and ML-DSA-65 with Ed25519. A stolen unlocked device, a weak passphrase, or a future break of those algorithms is outside that protection.
        </p>
        <p>
          Argon2id runs in plain JavaScript and does not need WebAssembly or JavaScript JIT. On a slow phone the key step can take a while. The page stays usable, and Cancel stops it. New vaults store the memory and time cost in the file, with a minimum of 19 MiB and 2 passes.
        </p>
      </ToolkitNotice>
      <ToolkitHow
        summary={
          <>
            <p>This vault keeps notes, files, photos, videos, and secrets you choose to store. You unlock it with a passphrase, and optionally a keyfile. The vault lives as a downloadable file. You can also keep an encrypted copy in this browser. Nothing is sent to a server.</p>
            <p>Quantum-resistant here means the vault file uses a 256-bit symmetric key. Sharing and the drop handshake add hybrid post-quantum key exchange. That does not protect an unlocked screen, a weak passphrase, or a compromised browser.</p>
          </>
        }
        details={
          <>
            <p>Each item gets its own random key and is sealed with XChaCha20-Poly1305. The master key wraps those item keys. The master key comes from Argon2id over the passphrase, or the passphrase plus the keyfile bytes. A fast device uses 64 MiB, 3 passes, and parallelism 1. A slower device can go down to 19 MiB and 2 passes. The chosen memory and time costs are stored in the file header.</p>
            <p>The optional keyfile is a second factor. The same file is required to unlock. The vault is stored only as a downloadable .lepvault file, and optionally as an encrypted copy in this browser’s IndexedDB. The page locks after 5 minutes without a pointer or key press, and when the tab is hidden.</p>
            <p>Sharing one item uses hybrid key exchange: ML-KEM-768 with X25519. The share is signed with ML-DSA-65 and Ed25519. The opt-in seeder backup sends the already encrypted vault over the same drop path. That transfer uses the hybrid ML-KEM-768 and X25519 handshake. It does not add a separate ML-DSA signature. The seeder receives ciphertext and a seed capability, not the passphrase.</p>
          </>
        }
      />

      <div className="bg-modal space-y-3 rounded-2xl border p-4">
        <input type="password" autoComplete="off" value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Passphrase" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
        <p className="text-sm">Strength: {score.label}</p>
        <ToolkitFileButton
          label="Select keyfile"
          onFiles={async files => setKeyfile(files?.[0] ? new Uint8Array(await files[0].arrayBuffer()) : null)}
        />
        <p className="text-sm">Optional keyfile. The same file is required to unlock.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} className="bg-green-default rounded-full px-4 py-2 text-sm font-semibold text-black disabled:opacity-60" onClick={() => void persist([])}>
            Create vault
          </button>
          <ToolkitFileButton
            label="Import vault"
            accept=".lepvault"
            onFiles={async files => {
              const file = files?.[0]
              if (file) await unlockBytes(new Uint8Array(await file.arrayBuffer()))
            }}
          />
          <button
            type="button"
            className="rounded-full border px-4 py-2 text-sm"
            onClick={async () => {
              const blob = await loadDeviceVault()
              if (!blob) setError('No vault is stored on this device.')
              else await unlockBytes(blob)
            }}
          >
            Unlock from this device
          </button>
          <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => lock()}>
            Lock
          </button>
        </div>
      </div>
      <KdfStatus busy={busy} progress={progress} label={kdfLabel} onCancel={() => abort.current?.abort()} />
      <DistributedStorage passphrase={passphrase} keyfile={keyfile} />
      <div className="bg-modal space-y-3 rounded-2xl border p-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={backupOn}
            onChange={event => {
              if (event.target.checked) void enableBackup()
              else removeBackup()
            }}
          />
          Back up my encrypted vault to the Leprechaun seeder
        </label>
        <p className="text-sm">
          Off unless you turn it on. The seeder receives ciphertext only. Anyone with the restore link can fetch that ciphertext and cannot open it without your passphrase. Use a strong passphrase. Copy the restore link before leaving this page. The link is not stored in this browser. Turning this off removes the backup.
        </p>
        {configuredSeederInbox() ? null : (
          <input value={seederInvite} onChange={event => setSeederInvite(event.target.value)} placeholder="Seeder inbox invite" spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-xs outline-none" />
        )}
        {restoreLink ? (
          <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void navigator.clipboard.writeText(restoreLink)}>
            Copy restore link
          </button>
        ) : null}
        {backupOn ? (
          <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => removeBackup()}>
            Remove backup
          </button>
        ) : null}
        {pendingRestore ? (
          <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void unlockBytes(pendingRestore)}>
            Open restored vault
          </button>
        ) : null}
        {backupNote ? <p className="text-sm">{backupNote}</p> : null}
      </div>

      {unlocked ? (
        <div className="space-y-4">
          <div className="bg-modal space-y-3 rounded-2xl border p-4">
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search decrypted index" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
            <input value={folder} onChange={event => setFolder(event.target.value)} placeholder="Folder" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
            <ToolkitFileButton label="Choose files" multiple onFiles={files => void addFiles(files, 'file')} />
            <ToolkitFileButton label="Select photo(s)" accept="image/*" onFiles={files => void addFiles(files, 'photo')} />
            <ToolkitFileButton label="Choose file" accept="video/*" onFiles={files => void addFiles(files, 'video')} />
            <NoteBox onAdd={text => void addNote(text)} />
            <SecretBox onAdd={(seed, address, notes) => void addSecret(seed, address, notes)} />
          </div>

          <ul className="space-y-3">
            {visible.map(item => (
              <li key={item.id} className="bg-modal rounded-2xl border p-4">
                <p className="text-txt-high-contrast font-medium">
                  {item.name} · {item.kind} · {item.folder}
                </p>
                {item.kind === 'note' ? <p className="mt-2 whitespace-pre-wrap text-sm">{new TextDecoder().decode(item.bytes)}</p> : null}
                {item.kind === 'secret' ? (
                  <div className="mt-2 space-y-2 text-sm">
                    {item.secret?.seed ? (
                      <p className="font-mono break-all">{reveal[item.id] ? item.secret.seed : '•••• •••• •••• •••• •••• •••• •••• ••••'}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="rounded-full border px-3 py-1" onClick={() => setReveal(current => ({ ...current, [item.id]: !current[item.id] }))}>
                        {reveal[item.id] ? 'Mask' : 'Reveal'}
                      </button>
                      {item.secret?.seed ? (
                        <button type="button" className="rounded-full border px-3 py-1" onClick={() => void copySecret(item.secret?.seed || '')}>
                          Copy seed
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                {item.kind === 'photo' || item.kind === 'video' ? (
                  <button
                    type="button"
                    className="mt-2 rounded-full border px-3 py-1 text-sm"
                    onClick={() => {
                      const copy = new Uint8Array(item.bytes.byteLength)
                      copy.set(item.bytes)
                      const url = URL.createObjectURL(new Blob([copy], { type: item.mime }))
                      setPreview({ url, mime: item.mime })
                    }}
                  >
                    Preview
                  </button>
                ) : null}
              </li>
            ))}
          </ul>

          {preview ? (
            preview.mime.startsWith('video/') ? (
              <video src={preview.url} controls className="w-full rounded-2xl" />
            ) : (
              // Preview stays in memory. The decrypted bytes are not written to disk.
              <img src={preview.url} alt="" className="max-h-96 rounded-2xl" />
            )
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-full border px-4 py-2 text-sm"
              onClick={async () => {
                const blob = await persist(items)
                if (blob) download('vault.lepvault', blob)
              }}
            >
              Download vault file
            </button>
            <button
              type="button"
              className="rounded-full border px-4 py-2 text-sm"
              onClick={async () => {
                const blob = await persist(items)
                if (!blob) return
                await saveDeviceVault(blob)
                setStatus('Encrypted vault saved on this device.')
              }}
            >
              Save encrypted copy on this device
            </button>
            <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void wipeDeviceVault().then(() => setStatus('Device copy wiped.'))}>
              Wipe device copy
            </button>
          </div>
          <div className="bg-modal space-y-2 rounded-2xl border p-4">
            <input type="password" value={nextPass} onChange={event => setNextPass(event.target.value)} placeholder="New passphrase" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
            <button
              type="button"
              className="rounded-full border px-4 py-2 text-sm"
              onClick={async () => {
                const blob = await persist(items, nextPass)
                if (!blob) return
                setPassphrase(nextPass)
                download('vault.lepvault', blob)
                setStatus('Passphrase rotated. Download the new vault file.')
              }}
            >
              Rotate passphrase
            </button>
          </div>
          <div className="bg-modal space-y-2 rounded-2xl border p-4">
            <p className="text-txt-high-contrast text-sm font-medium">Item health</p>
            <ul className="space-y-1 text-sm">
              {itemHealth.map(row => (
                <li key={row.id}>
                  {row.name}: {row.status}
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-modal space-y-2 rounded-2xl border p-4">
            <p className="text-txt-high-contrast text-sm font-medium">Share one item</p>
            <p className="text-sm">Sharing uses ML-KEM-768 with X25519, and ML-DSA-65 with Ed25519. The share file stays on this device.</p>
            <button
              type="button"
              className="rounded-full border px-4 py-2 text-sm"
              onClick={() => {
                const keys = generateShareKeys()
                setShareKeys(keys)
                setShareSecret(exportShareSecret(keys))
                setRecipientPublic(exportSharePublic(keys))
              }}
            >
              Generate share keys
            </button>
            <textarea value={recipientPublic} onChange={event => setRecipientPublic(event.target.value)} placeholder="Recipient public key" className="bg-body min-h-20 w-full rounded-xl border p-3 font-mono text-xs outline-none" />
            <button
              type="button"
              className="rounded-full border px-4 py-2 text-sm"
              onClick={() => {
                const item = items[0]
                if (!item || !shareKeys || !recipientPublic.trim()) {
                  setError('Generate keys, paste a recipient public key, and keep at least one item.')
                  return
                }
                download('item.lepshare', shareItem(item, recipientPublic, shareKeys))
                setStatus('Share file downloaded.')
              }}
            >
              Share first item
            </button>
            <textarea value={shareSecret} onChange={event => setShareSecret(event.target.value)} placeholder="Share secret key" className="bg-body min-h-20 w-full rounded-xl border p-3 font-mono text-xs outline-none" />
            <ToolkitFileButton
              label="Choose file"
              accept=".lepshare"
              onFiles={async files => {
                const file = files?.[0]
                if (!file) return
                try {
                  const item = openSharedItem(new Uint8Array(await file.arrayBuffer()), shareSecret)
                  const text = item.kind === 'note' ? new TextDecoder().decode(item.bytes) : item.name
                  setOpenedShare(text)
                  setStatus('Share opened.')
                } catch (caught) {
                  setError(caught instanceof Error ? caught.message : 'The share could not be opened.')
                }
              }}
            />
            {openedShare ? <p className="text-sm">Opened share: {openedShare}</p> : null}
          </div>
        </div>
      ) : null}

      {health ? <p className="text-sm">{health}</p> : null}
      {error ? <p role="alert" className="text-lucian text-sm">{error}</p> : null}
      <p role="status" className="text-sm">
        {status}
      </p>
    </div>
  )
}

function NoteBox({ onAdd }: { onAdd: (text: string) => void }) {
  const [text, setText] = useState('')
  return (
    <div className="space-y-2">
      <textarea value={text} onChange={event => setText(event.target.value)} placeholder="Note" className="bg-body min-h-20 w-full rounded-xl border p-3 text-base outline-none" />
      <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => { onAdd(text); setText('') }}>
        Add note
      </button>
    </div>
  )
}

function SecretBox({ onAdd }: { onAdd: (seed: string, address: string, notes: string) => void }) {
  const [seed, setSeed] = useState('')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')
  return (
    <div className="space-y-2">
      <textarea value={seed} onChange={event => setSeed(event.target.value)} placeholder="25-word Monero seed" className="bg-body min-h-20 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
      <input value={address} onChange={event => setAddress(event.target.value)} placeholder="Address" className="bg-body w-full rounded-xl border p-3 font-mono text-sm outline-none" />
      <input value={notes} onChange={event => setNotes(event.target.value)} placeholder="Notes" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
      <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => { onAdd(seed, address, notes); setSeed(''); setAddress(''); setNotes('') }}>
        Add crypto secret
      </button>
    </div>
  )
}
