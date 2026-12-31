'use client'

import { FormEvent, useRef, useState } from 'react'
import { decryptLocker, encryptLocker } from '@/lib/tools/locker'
import { argonFailureMessage } from '@/lib/tools/argon2-kdf'
import { KdfStatus } from '@/components/tools/kdf-status'
import { decryptPgpMessage, encryptPgpMessage } from '@/lib/tools/pgp'
import { scorePassphrase } from '@/lib/tools/passphrase'
import { ToolkitFileButton } from '@/components/tools/toolkit-file-button'
import { ToolkitHow } from '@/components/tools/toolkit-how'
import { ToolkitNotice } from '@/components/tools/toolkit-notice'
import { zeroize } from '@/lib/tools/bytes'

function download(name: string, bytes: Uint8Array, type: string) {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const url = URL.createObjectURL(new Blob([copy], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

export function FileLocker() {
  const [mode, setMode] = useState<'pass' | 'pgp'>('pass')
  const [passphrase, setPassphrase] = useState('')
  const [confirmWeak, setConfirmWeak] = useState(false)
  const [publicKey, setPublicKey] = useState('')
  const [privateKey, setPrivateKey] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const abort = useRef<AbortController | null>(null)

  const begin = () => {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setProgress(0)
    return { signal: controller.signal, onProgress: (value: number) => setProgress(value) }
  }
  const score = scorePassphrase(passphrase)

  const encrypt = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setStatus('')
    if (!files.length) {
      setError('Choose at least one file.')
      return
    }
    if (mode === 'pass' && score.label === 'weak' && !confirmWeak) {
      setError(score.warning || 'Confirm the weak passphrase to continue.')
      return
    }
    const hooks = begin()
    try {
      for (const file of files) {
        const bytes = new Uint8Array(await file.arrayBuffer())
        if (mode === 'pass') {
          const packed = await encryptLocker(passphrase, { name: file.name, type: file.type || 'application/octet-stream', size: file.size }, bytes, undefined, hooks)
          download(`${file.name}.leplock`, packed, 'application/octet-stream')
        } else {
          const armored = await encryptPgpMessage(publicKey, JSON.stringify({ name: file.name, type: file.type, data: Array.from(bytes) }))
          download(`${file.name}.asc`, new TextEncoder().encode(armored), 'text/plain')
        }
        zeroize(bytes)
      }
      setStatus('Encrypted in this browser. Nothing was uploaded.')
    } catch (caught) {
      setError(argonFailureMessage(caught))
    } finally {
      setBusy(false)
      abort.current = null
    }
  }

  const decrypt = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    const hooks = begin()
    try {
      for (const file of files) {
        if (file.name.endsWith('.asc') || mode === 'pgp') {
          const text = await file.text()
          const plain = await decryptPgpMessage(privateKey, passphrase, text)
          const parsed = JSON.parse(plain) as { name: string; type: string; data: number[] }
          download(parsed.name, Uint8Array.from(parsed.data), parsed.type || 'application/octet-stream')
        } else {
          const packed = new Uint8Array(await file.arrayBuffer())
          const opened = await decryptLocker(passphrase, packed, hooks)
          download(opened.meta.name, opened.bytes, opened.meta.type)
          zeroize(opened.bytes)
        }
      }
      setStatus('Decrypted in this browser.')
    } catch (caught) {
      setError(argonFailureMessage(caught))
    } finally {
      setBusy(false)
      abort.current = null
    }
  }

  return (
    <div className="space-y-6">
      <ToolkitNotice>
        <p>Files, passphrases, and keys stay in this browser. Nothing is uploaded or stored. Argon2id runs in plain JavaScript and does not need WebAssembly or JavaScript JIT. A fast device uses 64 MiB. A slow phone uses at least 19 MiB and 2 passes, and the file stores those values. A large file is processed in 64 KiB authenticated chunks.</p>
      </ToolkitNotice>
      <ToolkitHow
        summary={
          <p>Choose files, then encrypt them with a passphrase or a recipient PGP public key. The encrypted download stays on this device. Decrypt needs the same passphrase, or the matching private key.</p>
        }
        details={
          <>
            <p>Passphrase archives are LEPLOCK1 files. The key comes from Argon2id. A fast device uses 64 MiB, 3 passes, and parallelism 1. A slower device can go down to 19 MiB and 2 passes. Those values are stored in the file header.</p>
            <p>The file is sealed with XChaCha20-Poly1305 in 64 KiB chunks. Each chunk is authenticated. Decrypt checks every chunk and a final hash.</p>
            <p>PGP mode wraps the file in an OpenPGP message to the public key you paste. This page does not upload the file, the passphrase, or the key.</p>
          </>
        }
      />
      <div className="flex gap-2">
        <button type="button" className={`rounded-full border px-4 py-2 text-sm ${mode === 'pass' ? 'border-menu-gold' : ''}`} onClick={() => setMode('pass')}>
          Passphrase
        </button>
        <button type="button" className={`rounded-full border px-4 py-2 text-sm ${mode === 'pgp' ? 'border-menu-gold' : ''}`} onClick={() => setMode('pgp')}>
          PGP public key
        </button>
      </div>
      <form className="bg-modal space-y-3 rounded-2xl border p-4" onSubmit={event => void encrypt(event)}>
        <ToolkitFileButton label="Choose files" multiple onFiles={files => setFiles(Array.from(files ?? []))} />
        {mode === 'pass' ? (
          <>
            <input type="password" autoComplete="off" spellCheck={false} value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Passphrase" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
            <p className="text-sm">
              Strength: {score.label} ({score.bits} bits)
            </p>
            {score.label === 'weak' ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={confirmWeak} onChange={event => setConfirmWeak(event.target.checked)} />
                Use this weak passphrase anyway
              </label>
            ) : null}
          </>
        ) : (
          <textarea value={publicKey} onChange={event => setPublicKey(event.target.value)} placeholder="Recipient public key" spellCheck={false} className="bg-body min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
        )}
        <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
          Encrypt and download
        </button>
      </form>
      <form className="bg-modal space-y-3 rounded-2xl border p-4" onSubmit={event => void decrypt(event)}>
        <p className="text-txt-high-contrast text-sm font-medium">Decrypt</p>
        <ToolkitFileButton label="Choose files" multiple onFiles={files => setFiles(Array.from(files ?? []))} />
        <input type="password" autoComplete="off" spellCheck={false} value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Passphrase" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
        {mode === 'pgp' ? (
          <textarea value={privateKey} onChange={event => setPrivateKey(event.target.value)} placeholder="Private key" spellCheck={false} className="bg-body min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
        ) : null}
        <button type="submit" disabled={busy} className="rounded-full border px-5 py-2.5 text-sm font-semibold">
          Decrypt and download
        </button>
      </form>
      <KdfStatus busy={busy && mode === 'pass'} progress={progress} label="Deriving the locker key" onCancel={() => abort.current?.abort()} />
      {error ? <p role="alert" className="text-lucian text-sm">{error}</p> : null}
      {status ? <p role="status" className="text-sm">{status}</p> : null}
    </div>
  )
}
