'use client'

import { FormEvent, useEffect, useState } from 'react'
import {
  decryptPgpMessage,
  encryptPgpMessage,
  generatePgpKey,
  inspectPgpKey,
  signPgpMessage,
  verifyPgpMessage,
  type PgpKeyInfo
} from '@/lib/tools/pgp'
import { ToolkitHow } from '@/components/tools/toolkit-how'
import { ToolkitNotice } from '@/components/tools/toolkit-notice'

type Tab = 'generate' | 'encrypt' | 'decrypt' | 'sign' | 'verify' | 'inspect'

const TABS: { id: Tab; label: string }[] = [
  { id: 'generate', label: 'Generate' },
  { id: 'encrypt', label: 'Encrypt' },
  { id: 'decrypt', label: 'Decrypt' },
  { id: 'sign', label: 'Sign' },
  { id: 'verify', label: 'Verify' },
  { id: 'inspect', label: 'Inspect' }
]

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

function downloadText(filename: string, value: string) {
  const blob = new Blob([value], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function PgpTools() {
  const [tab, setTab] = useState<Tab>('generate')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [publicKey, setPublicKey] = useState('')
  const [privateKey, setPrivateKey] = useState('')
  const [plain, setPlain] = useState('')
  const [cipher, setCipher] = useState('')
  const [signed, setSigned] = useState('')
  const [inspectArmored, setInspectArmored] = useState('')
  const [info, setInfo] = useState<PgpKeyInfo | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const clearAll = () => {
    setName('')
    setEmail('')
    setPassphrase('')
    setPublicKey('')
    setPrivateKey('')
    setPlain('')
    setCipher('')
    setSigned('')
    setInspectArmored('')
    setInfo(null)
    setStatus('')
    setError('')
  }

  useEffect(() => {
    const onHide = () => clearAll()
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      clearAll()
    }
  }, [])

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await work()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That PGP operation failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <ToolkitNotice>
        <p>
          <strong className="text-txt-high-contrast">Private keys, passphrases, and plaintext stay in this browser.</strong> Nothing is uploaded, stored,
          or written to local storage. For a high-stakes key, generate it offline on a machine you control, not in a website tab.
        </p>
      </ToolkitNotice>
      <ToolkitHow
        summary={
          <p>Generate a key, encrypt or decrypt a message, sign, verify, or inspect a key. Private keys and plaintext stay in this tab. This page does not store them.</p>
        }
        details={
          <>
            <p>New keys use OpenPGP curve25519. A passphrase, if you set one, protects the private key with OpenPGP iterated S2K. That step stays on the main thread and does not load a WebAssembly Argon2 module.</p>
            <p>Encrypt uses the recipient public key. Decrypt needs the matching private key and its passphrase. Sign produces a cleartext signed message. Verify checks that signature against the public key.</p>
            <p>Inspect reads a public or private key and shows the fingerprint, user ids, dates, and algorithm. Nothing is uploaded.</p>
          </>
        }
      />
      <div className="flex flex-wrap gap-2">
        {TABS.map(item => (
          <button key={item.id} type="button" className={`rounded-full border px-3 py-2 text-sm ${tab === item.id ? 'border-menu-gold' : ''}`} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
        <button type="button" className="rounded-full border px-3 py-2 text-sm" onClick={clearAll}>
          Clear all
        </button>
      </div>

      {tab === 'generate' ? (
        <form
          className="bg-modal space-y-3 rounded-2xl border p-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void run(async () => {
              const keys = await generatePgpKey({ name, email, passphrase })
              setPublicKey(keys.publicKey)
              setPrivateKey(keys.privateKey)
              setStatus(`Created a curve25519 key. Fingerprint ${keys.fingerprint}`)
            })
          }}
        >
          <input value={name} onChange={event => setName(event.target.value)} placeholder="Name (optional)" autoComplete="off" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
          <input value={email} onChange={event => setEmail(event.target.value)} placeholder="Email (optional)" autoComplete="off" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
          <input value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Passphrase (optional)" type="password" autoComplete="new-password" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
          <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
            {busy ? 'Generating…' : 'Generate keypair'}
          </button>
        </form>
      ) : null}

      {tab === 'encrypt' ? (
        <form
          className="bg-modal space-y-3 rounded-2xl border p-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void run(async () => {
              setCipher(await encryptPgpMessage(publicKey, plain))
              setStatus('Encrypted in this browser.')
            })
          }}
        >
          <textarea value={publicKey} onChange={event => setPublicKey(event.target.value)} placeholder="Public key" className="bg-body min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          <textarea value={plain} onChange={event => setPlain(event.target.value)} placeholder="Message" className="bg-body min-h-28 w-full rounded-xl border p-3 text-base outline-none" />
          <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
            Encrypt
          </button>
        </form>
      ) : null}

      {tab === 'decrypt' ? (
        <form
          className="bg-modal space-y-3 rounded-2xl border p-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void run(async () => {
              setPlain(await decryptPgpMessage(privateKey, passphrase, cipher))
              setStatus('Decrypted in this browser.')
            })
          }}
        >
          <textarea value={privateKey} onChange={event => setPrivateKey(event.target.value)} placeholder="Private key" className="bg-body min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          <input value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Passphrase" type="password" autoComplete="off" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
          <textarea value={cipher} onChange={event => setCipher(event.target.value)} placeholder="Encrypted message" className="bg-body min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
            Decrypt
          </button>
        </form>
      ) : null}

      {tab === 'sign' ? (
        <form
          className="bg-modal space-y-3 rounded-2xl border p-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void run(async () => {
              setSigned(await signPgpMessage(privateKey, passphrase, plain))
              setStatus('Cleartext signature created.')
            })
          }}
        >
          <textarea value={privateKey} onChange={event => setPrivateKey(event.target.value)} placeholder="Private key" className="bg-body min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          <input value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Passphrase" type="password" autoComplete="off" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
          <textarea value={plain} onChange={event => setPlain(event.target.value)} placeholder="Message" className="bg-body min-h-28 w-full rounded-xl border p-3 text-base outline-none" />
          <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
            Sign
          </button>
        </form>
      ) : null}

      {tab === 'verify' ? (
        <form
          className="bg-modal space-y-3 rounded-2xl border p-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void run(async () => {
              const result = await verifyPgpMessage(publicKey, signed)
              setPlain(result.text)
              if (result.ok) setStatus(result.detail)
              else setError(result.detail)
            })
          }}
        >
          <textarea value={publicKey} onChange={event => setPublicKey(event.target.value)} placeholder="Public key" className="bg-body min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          <textarea value={signed} onChange={event => setSigned(event.target.value)} placeholder="Signed message" className="bg-body min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
            Verify
          </button>
        </form>
      ) : null}

      {tab === 'inspect' ? (
        <form
          className="bg-modal space-y-3 rounded-2xl border p-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void run(async () => {
              setInfo(await inspectPgpKey(inspectArmored))
              setStatus('Key inspected in this browser.')
            })
          }}
        >
          <textarea value={inspectArmored} onChange={event => setInspectArmored(event.target.value)} placeholder="Public or private key" className="bg-body min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
            Inspect
          </button>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-lucian text-sm">
          {error}
        </p>
      ) : null}
      {status ? (
        <p role="status" className="text-sm">
          {status}
        </p>
      ) : null}

      {publicKey ? (
        <KeyBlock label="Public key" value={publicKey} filename="public.asc" />
      ) : null}
      {privateKey ? (
        <KeyBlock label="Private key" value={privateKey} filename="private.asc" />
      ) : null}
      {cipher ? <KeyBlock label="Encrypted message" value={cipher} filename="message.asc" /> : null}
      {signed ? <KeyBlock label="Signed message" value={signed} filename="signed.asc" /> : null}
      {plain && (tab === 'decrypt' || tab === 'verify') ? (
        <div className="bg-modal rounded-2xl border p-4">
          <p className="text-txt-high-contrast text-sm font-medium">Plaintext</p>
          <pre className="mt-2 whitespace-pre-wrap text-sm">{plain}</pre>
        </div>
      ) : null}
      {info ? (
        <dl className="bg-modal space-y-2 rounded-2xl border p-4 text-sm">
          <div>
            <dt className="text-txt-label-small">Fingerprint</dt>
            <dd className="font-mono break-all">{info.fingerprint}</dd>
          </div>
          <div>
            <dt className="text-txt-label-small">User IDs</dt>
            <dd>{info.userIds.join(', ') || '—'}</dd>
          </div>
          <div>
            <dt className="text-txt-label-small">Created</dt>
            <dd>{info.created}</dd>
          </div>
          <div>
            <dt className="text-txt-label-small">Expires</dt>
            <dd>{info.expires}</dd>
          </div>
          <div>
            <dt className="text-txt-label-small">Algorithm</dt>
            <dd>
              {info.algorithm} {info.bits}
            </dd>
          </div>
        </dl>
      ) : null}
    </div>
  )
}

function KeyBlock({ label, value, filename }: { label: string; value: string; filename: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="bg-modal rounded-2xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-txt-high-contrast text-sm font-medium">{label}</p>
        <div className="flex gap-2">
          <button
            type="button"
            className="rounded-full border px-3 py-1 text-xs"
            onClick={() => {
              void copyText(value).then(ok => setCopied(ok))
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" className="rounded-full border px-3 py-1 text-xs" onClick={() => downloadText(filename, value)}>
            Download
          </button>
        </div>
      </div>
      <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-xs">{value}</pre>
    </div>
  )
}
