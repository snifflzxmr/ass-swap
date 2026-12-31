'use client'

import { FormEvent, useEffect, useState } from 'react'
import {
  decryptPgpMessage,
  encryptPgpMessage,
  generatePgpKey,
  inspectPgpKey,
  pgpFailureMessage,
  signPgpMessage,
  verifyPgpMessage,
  type PgpKeyInfo
} from '@/lib/tools/pgp'

type Tab = 'generate' | 'import' | 'encrypt' | 'decrypt' | 'sign' | 'verify'

const TABS: { id: Tab; label: string }[] = [
  { id: 'generate', label: 'Generate key' },
  { id: 'import', label: 'Import key' },
  { id: 'encrypt', label: 'Encrypt' },
  { id: 'decrypt', label: 'Decrypt' },
  { id: 'sign', label: 'Sign' },
  { id: 'verify', label: 'Verify' }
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
  const [importArmored, setImportArmored] = useState('')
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
    setImportArmored('')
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

  const run = async (pending: string, action: Parameters<typeof pgpFailureMessage>[1], work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setStatus(pending)
    try {
      await work()
    } catch (caught) {
      setStatus('')
      setError(pgpFailureMessage(caught, action))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <aside className="bg-modal space-y-2 rounded-2xl border border-[var(--gold-edge)] p-4 text-sm leading-relaxed">
        <p>
          <strong className="text-txt-high-contrast">Keys, passphrases, and messages stay in this browser.</strong> Nothing is uploaded, stored, or sent to this site. Private keys never leave the tab.
        </p>
        <p>For a key you will rely on for a long time, create it offline on a machine you control.</p>
      </aside>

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
            void run('Creating a curve25519 key in this browser', 'generate', async () => {
              const keys = await generatePgpKey({ name, email, passphrase })
              setPublicKey(keys.publicKey)
              setPrivateKey(keys.privateKey)
              setStatus(`Key created. Fingerprint ${keys.fingerprint}. Save the private key somewhere safe.`)
            })
          }}
        >
          <h2 className="text-txt-high-contrast text-base font-semibold">Generate a key</h2>
          <ol className="text-txt-med-contrast list-decimal space-y-1 pl-5 text-sm">
            <li>Add a name if you want one on the key.</li>
            <li>Set a passphrase to lock the private key.</li>
            <li>Create the key, then save both the public key and the private key.</li>
          </ol>
          <label className="block text-sm">
            Name on the key
            <input value={name} onChange={event => setName(event.target.value)} placeholder="Optional" autoComplete="off" className="bg-body mt-1 w-full rounded-xl border p-3 text-base outline-none" />
          </label>
          <label className="block text-sm">
            Email on the key
            <input value={email} onChange={event => setEmail(event.target.value)} placeholder="Optional" autoComplete="off" className="bg-body mt-1 w-full rounded-xl border p-3 text-base outline-none" />
          </label>
          <label className="block text-sm">
            Passphrase for the private key
            <input value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Optional, but recommended" type="password" autoComplete="new-password" className="bg-body mt-1 w-full rounded-xl border p-3 text-base outline-none" />
          </label>
          <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
            Generate key
          </button>
        </form>
      ) : null}

      {tab === 'import' ? (
        <form
          className="bg-modal space-y-3 rounded-2xl border p-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void run('Reading the key in this browser', 'inspect', async () => {
              const next = await inspectPgpKey(importArmored)
              setInfo(next)
              if (importArmored.includes('PRIVATE KEY')) setPrivateKey(importArmored)
              else setPublicKey(importArmored)
              setStatus('Key loaded. It stayed in this browser.')
            })
          }}
        >
          <h2 className="text-txt-high-contrast text-base font-semibold">Import a key</h2>
          <ol className="text-txt-med-contrast list-decimal space-y-1 pl-5 text-sm">
            <li>Paste a public key or a private key, or choose a key file.</li>
            <li>Load it. Encrypt and verify use the public key. Decrypt and sign use the private key.</li>
          </ol>
          <label className="block text-sm">
            Public or private key
            <textarea value={importArmored} onChange={event => setImportArmored(event.target.value)} placeholder="Paste the key, including the BEGIN and END lines" className="bg-body mt-1 min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          </label>
          <label className="inline-flex cursor-pointer items-center rounded-full border px-4 py-2 text-sm">
            Choose a key file
            <input
              type="file"
              accept=".asc,.pgp,.key,text/plain"
              className="sr-only"
              onChange={event => {
                const file = event.target.files?.[0]
                if (!file) return
                void file.text().then(text => setImportArmored(text))
              }}
            />
          </label>
          <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
            Load key
          </button>
        </form>
      ) : null}

      {tab === 'encrypt' ? (
        <form
          className="bg-modal space-y-3 rounded-2xl border p-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void run('Encrypting in this browser', 'encrypt', async () => {
              setCipher(await encryptPgpMessage(publicKey, plain))
              setStatus('Encrypted. Only the matching private key can open this message.')
            })
          }}
        >
          <h2 className="text-txt-high-contrast text-base font-semibold">Encrypt a message</h2>
          <ol className="text-txt-med-contrast list-decimal space-y-1 pl-5 text-sm">
            <li>Paste the recipient’s public key.</li>
            <li>Write the message.</li>
            <li>Encrypt, then copy the encrypted block.</li>
          </ol>
          <label className="block text-sm">
            Recipient public key
            <textarea value={publicKey} onChange={event => setPublicKey(event.target.value)} className="bg-body mt-1 min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          </label>
          <label className="block text-sm">
            Message
            <textarea value={plain} onChange={event => setPlain(event.target.value)} className="bg-body mt-1 min-h-28 w-full rounded-xl border p-3 text-base outline-none" />
          </label>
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
            void run('Decrypting in this browser', 'decrypt', async () => {
              setPlain(await decryptPgpMessage(privateKey, passphrase, cipher))
              setStatus('Decrypted in this browser.')
            })
          }}
        >
          <h2 className="text-txt-high-contrast text-base font-semibold">Decrypt a message</h2>
          <ol className="text-txt-med-contrast list-decimal space-y-1 pl-5 text-sm">
            <li>Paste your private key.</li>
            <li>Enter the passphrase if the key has one.</li>
            <li>Paste the encrypted message and decrypt.</li>
          </ol>
          <label className="block text-sm">
            Your private key
            <textarea value={privateKey} onChange={event => setPrivateKey(event.target.value)} className="bg-body mt-1 min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          </label>
          <label className="block text-sm">
            Passphrase
            <input value={passphrase} onChange={event => setPassphrase(event.target.value)} type="password" autoComplete="off" className="bg-body mt-1 w-full rounded-xl border p-3 text-base outline-none" />
          </label>
          <label className="block text-sm">
            Encrypted message
            <textarea value={cipher} onChange={event => setCipher(event.target.value)} className="bg-body mt-1 min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          </label>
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
            void run('Signing in this browser', 'sign', async () => {
              setSigned(await signPgpMessage(privateKey, passphrase, plain))
              setStatus('Signed. The message stays readable, and the signature shows it came from this key.')
            })
          }}
        >
          <h2 className="text-txt-high-contrast text-base font-semibold">Sign a message</h2>
          <ol className="text-txt-med-contrast list-decimal space-y-1 pl-5 text-sm">
            <li>Paste your private key and passphrase.</li>
            <li>Write the message.</li>
            <li>Sign, then share the signed message and your public key.</li>
          </ol>
          <label className="block text-sm">
            Your private key
            <textarea value={privateKey} onChange={event => setPrivateKey(event.target.value)} className="bg-body mt-1 min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          </label>
          <label className="block text-sm">
            Passphrase
            <input value={passphrase} onChange={event => setPassphrase(event.target.value)} type="password" autoComplete="off" className="bg-body mt-1 w-full rounded-xl border p-3 text-base outline-none" />
          </label>
          <label className="block text-sm">
            Message
            <textarea value={plain} onChange={event => setPlain(event.target.value)} className="bg-body mt-1 min-h-28 w-full rounded-xl border p-3 text-base outline-none" />
          </label>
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
            void run('Checking the signature in this browser', 'verify', async () => {
              const result = await verifyPgpMessage(publicKey, signed)
              setPlain(result.text)
              if (result.ok) setStatus('Signature matches this public key.')
              else setError('Signature does not match this public key, or the message was changed.')
            })
          }}
        >
          <h2 className="text-txt-high-contrast text-base font-semibold">Verify a signature</h2>
          <ol className="text-txt-med-contrast list-decimal space-y-1 pl-5 text-sm">
            <li>Paste the signer’s public key.</li>
            <li>Paste the signed message.</li>
            <li>Verify. A match means this key signed that exact message.</li>
          </ol>
          <label className="block text-sm">
            Signer public key
            <textarea value={publicKey} onChange={event => setPublicKey(event.target.value)} className="bg-body mt-1 min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          </label>
          <label className="block text-sm">
            Signed message
            <textarea value={signed} onChange={event => setSigned(event.target.value)} className="bg-body mt-1 min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none" />
          </label>
          <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
            Verify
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

      {publicKey ? <KeyBlock label="Public key" value={publicKey} filename="public.asc" /> : null}
      {privateKey ? <KeyBlock label="Private key" value={privateKey} filename="private.asc" /> : null}
      {cipher ? <KeyBlock label="Encrypted message" value={cipher} filename="message.asc" /> : null}
      {signed ? <KeyBlock label="Signed message" value={signed} filename="signed.asc" /> : null}
      {plain && (tab === 'decrypt' || tab === 'verify') ? (
        <div className="bg-modal rounded-2xl border p-4">
          <p className="text-txt-high-contrast text-sm font-medium">Message</p>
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
            <dt className="text-txt-label-small">Names on the key</dt>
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
