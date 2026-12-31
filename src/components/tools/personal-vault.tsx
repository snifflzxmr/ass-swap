'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ToolkitNotice } from '@/components/tools/toolkit-notice'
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
  const idle = useRef<number | null>(null)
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
    return () => {
      window.removeEventListener('pointerdown', bump)
      window.removeEventListener('keydown', bump)
      document.removeEventListener('visibilitychange', hide)
      if (idle.current) window.clearTimeout(idle.current)
      lock()
    }
  }, [])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter(item => {
      const hay = `${item.name} ${item.folder} ${item.tags.join(' ')} ${item.kind}`.toLowerCase()
      return !q || hay.includes(q)
    })
  }, [items, query])

  const persist = async (next: SafeItem[], pass = passphrase) => {
    const blob = await createSafe(pass, keyfile, next)
    setItems(next)
    setItemHealth(next.map(item => ({ id: item.id, name: item.name, status: 'Healthy' as const })))
    setUnlocked(true)
    setStatus('Unlocked')
    return blob
  }

  const unlockBytes = async (blob: Uint8Array) => {
    setError('')
    const inspected = inspectSafe(blob)
    setHealth(`${inspected.format} v${inspected.version}, Argon2id m=${inspected.memoryKiB} t=${inspected.time}${inspected.weak ? ', re-key recommended' : ''}`)
    try {
      const opened = await unlockSafe(blob, passphrase, keyfile)
      setItems(opened.items)
      setItemHealth(opened.health.itemHealth)
      setUnlocked(true)
      const damaged = opened.health.itemHealth.filter(row => row.status === 'Corrupted').length
      setStatus(damaged ? `Opened ${opened.items.length} items. ${damaged} corrupted.` : `Healthy. ${opened.items.length} items.`)
      setHealth(`${opened.health.format} v${opened.health.version}, ${opened.health.items} items, ${opened.health.status}`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unlock failed.')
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
          <strong className="text-txt-high-contrast">This site never asks for a seed.</strong> This vault is only for your own safekeeping. Secrets stay in this tab. Nothing is uploaded.
        </p>
        <p>
          Quantum-resistant here means the vault file uses a 256-bit symmetric key from Argon2id and XChaCha20-Poly1305. That layer is not broken by known quantum attacks. Sharing to another person’s key, and the drop handshake, use ML-KEM-768 with X25519 and ML-DSA-65 with Ed25519. A stolen unlocked device, a weak passphrase, or a future break of those algorithms is outside that protection.
        </p>
      </ToolkitNotice>

      <div className="bg-modal space-y-3 rounded-2xl border p-4">
        <input type="password" autoComplete="off" value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Passphrase" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
        <p className="text-sm">Strength: {score.label}</p>
        <input type="file" onChange={async event => setKeyfile(event.target.files?.[0] ? new Uint8Array(await event.target.files[0].arrayBuffer()) : null)} />
        <p className="text-sm">Optional keyfile. The same file is required to unlock.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="bg-green-default rounded-full px-4 py-2 text-sm font-semibold text-black" onClick={() => void persist([])}>
            Create vault
          </button>
          <label className="rounded-full border px-4 py-2 text-sm">
            Unlock file
            <input
              type="file"
              accept=".lepvault"
              className="hidden"
              onChange={async event => {
                const file = event.target.files?.[0]
                if (file) await unlockBytes(new Uint8Array(await file.arrayBuffer()))
              }}
            />
          </label>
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

      {unlocked ? (
        <div className="space-y-4">
          <div className="bg-modal space-y-3 rounded-2xl border p-4">
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search decrypted index" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
            <input value={folder} onChange={event => setFolder(event.target.value)} placeholder="Folder" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
            <label className="block text-sm">
              Add files
              <input aria-label="Add files" type="file" multiple onChange={event => void addFiles(event.target.files, 'file')} />
            </label>
            <label className="block text-sm">
              Add photo
              <input aria-label="Add photo" type="file" accept="image/*" onChange={event => void addFiles(event.target.files, 'photo')} />
            </label>
            <label className="block text-sm">
              Add video
              <input aria-label="Add video" type="file" accept="video/*" onChange={event => void addFiles(event.target.files, 'video')} />
            </label>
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
              onClick={async () => download('vault.lepvault', await createSafe(passphrase, keyfile, items))}
            >
              Download vault file
            </button>
            <button
              type="button"
              className="rounded-full border px-4 py-2 text-sm"
              onClick={async () => {
                await saveDeviceVault(await createSafe(passphrase, keyfile, items))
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
            <label className="block text-sm">
              Open share file
              <input
                aria-label="Open share file"
                type="file"
                accept=".lepshare"
                onChange={async event => {
                  const file = event.target.files?.[0]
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
            </label>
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
