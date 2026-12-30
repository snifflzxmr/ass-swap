'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  clearSessionKey,
  decryptBytes,
  decryptText,
  encryptBytesForPair,
  encryptForPair,
  openPaidMessage,
  readSessionKey,
  sealPaidMessage,
  writeSessionKey
} from '@/lib/social/dm-crypto'

type Convo = { id: string; peer_username: string; unread: number; accepted: number; request_for: string | null }
type Msg = {
  id: string
  senderId: string
  ciphertext: string
  wrap: string | null
  priceUsd: string | null
  locked: boolean
  createdAt: string
  attachments: string[]
}

export function SocialDmApp({
  me,
  myPublicKey,
  conversationId,
  peerUsername,
  selling
}: {
  me: string
  myPublicKey: string
  conversationId?: string
  peerUsername?: string
  selling?: boolean
}) {
  const [keyText, setKeyText] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [keep, setKeep] = useState(false)
  const [ready, setReady] = useState(false)
  const [tab, setTab] = useState<'inbox' | 'requests'>('inbox')
  const [convos, setConvos] = useState<Convo[]>([])
  const [messages, setMessages] = useState<Msg[]>([])
  const [plain, setPlain] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState('')
  const [price, setPrice] = useState('')
  const [error, setError] = useState('')
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    const existing = readSessionKey()
    if (existing) {
      setKeyText(existing)
      setReady(true)
    }
  }, [])

  async function refresh() {
    const list = await fetch(`/api/social/messages?tab=${tab}`, { headers: { accept: 'application/json' }, cache: 'no-store' })
    if (list.ok) {
      const data = (await list.json()) as { conversations?: Convo[]; unread?: number }
      setConvos(data.conversations ?? [])
      setUnread(data.unread ?? 0)
    }
    if (conversationId) {
      const thread = await fetch(`/api/social/messages/c/${conversationId}`, { headers: { accept: 'application/json' }, cache: 'no-store' })
      if (thread.ok) {
        const data = (await thread.json()) as { messages?: Msg[] }
        setMessages(data.messages ?? [])
      }
    }
  }

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 10_000)
    return () => window.clearInterval(timer)
  }, [tab, conversationId])

  useEffect(() => {
    if (!ready || !keyText) return
    void (async () => {
      const next: Record<string, string> = {}
      for (const message of messages) {
        if (message.locked || !message.ciphertext) continue
        try {
          next[message.id] = message.wrap
            ? await openPaidMessage(message.ciphertext, message.wrap, keyText, passphrase || undefined)
            : await decryptText(message.ciphertext, keyText, passphrase || undefined)
        } catch {
          next[message.id] = 'Could not decrypt this message with the key in this session.'
        }
      }
      setPlain(next)
    })()
  }, [messages, ready, keyText, passphrase])

  const peer = peerUsername ?? convos.find(row => row.id === conversationId)?.peer_username

  async function send() {
    setError('')
    if (!peer) return
    try {
      const peerRes = await fetch(`/api/social/messages/peer/${peer}`, { headers: { accept: 'application/json' } })
      const peerData = (await peerRes.json()) as { publicKey?: string; error?: string }
      if (!peerRes.ok || !peerData.publicKey) throw new Error(peerData.error || 'Could not load that public key.')
      const payload: Record<string, string> = { username: peer }
      if (price && selling) {
        const sealed = await sealPaidMessage(draft, myPublicKey, peerData.publicKey)
        payload.ciphertext = sealed.ciphertext
        payload.creatorWrap = sealed.creatorWrap
        payload.buyerWrap = sealed.buyerWrap
        payload.priceUsd = price
      } else {
        payload.ciphertext = await encryptForPair(draft, myPublicKey, peerData.publicKey)
      }
      const sent = await fetch('/api/social/messages/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(payload)
      })
      const data = (await sent.json()) as { conversationId?: string; error?: string }
      if (!sent.ok) throw new Error(data.error || 'Message could not be sent.')
      setDraft('')
      setPrice('')
      if (data.conversationId && data.conversationId !== conversationId) window.location.assign(`/social/messages/${data.conversationId}`)
      else await refresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Message could not be sent.')
    }
  }

  async function attach(file: File) {
    if (!peer) return
    if (file.size > 1_000_000) {
      setError('Images must be 1 MB or smaller.')
      return
    }
    const peerRes = await fetch(`/api/social/messages/peer/${peer}`, { headers: { accept: 'application/json' } })
    const peerData = (await peerRes.json()) as { publicKey?: string }
    if (!peerData.publicKey) return
    const armored = await encryptBytesForPair(new Uint8Array(await file.arrayBuffer()), myPublicKey, peerData.publicKey)
    const ciphertext = await encryptForPair('Sent an encrypted image.', myPublicKey, peerData.publicKey)
    await fetch('/api/social/messages/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ username: peer, ciphertext, attachment: armored })
    })
    await refresh()
  }

  const title = useMemo(() => (peer ? `Messages with @${peer}` : 'Messages'), [peer])

  return (
    <div className="social-panel social-dm">
      <h2>{title}</h2>
      <p className="social-muted">Unread in inbox: {unread}</p>
      {!ready ? (
        <form
          className="social-form"
          onSubmit={event => {
            event.preventDefault()
            writeSessionKey(keyText, keep)
            setReady(true)
          }}
        >
          <p>
            Paste your PGP private key to decrypt messages in this browser. The key stays in memory for this session. It is never sent to the
            server and never saved unless you opt in below.
          </p>
          <label>
            Private key
            <textarea value={keyText} onChange={event => setKeyText(event.target.value)} rows={8} className="font-mono text-xs" required />
          </label>
          <label>
            Passphrase, if the key has one
            <input type="password" value={passphrase} onChange={event => setPassphrase(event.target.value)} />
          </label>
          <label className="social-check">
            <input type="checkbox" checked={keep} onChange={event => setKeep(event.target.checked)} />
            Keep this key in sessionStorage until the tab closes
          </label>
          <button type="submit">Unlock messages</button>
        </form>
      ) : (
        <p>
          <button
            type="button"
            onClick={() => {
              clearSessionKey()
              setReady(false)
              setKeyText('')
            }}
          >
            Forget key
          </button>
        </p>
      )}
      {error ? <p className="social-error">{error}</p> : null}
      <div className="social-profile-tabs">
        <button type="button" onClick={() => setTab('inbox')}>
          Inbox
        </button>
        <button type="button" onClick={() => setTab('requests')}>
          Requests
        </button>
      </div>
      <ul className="social-side-list">
        {convos.map(convo => (
          <li key={convo.id}>
            <a href={`/social/messages/${convo.id}`}>
              @{convo.peer_username}
              {convo.unread ? ` · ${convo.unread} unread` : ''}
            </a>
            {tab === 'requests' ? (
              <form action="/api/social/messages/accept" method="post">
                <input type="hidden" name="conversationId" value={convo.id} />
                <button type="submit">Accept</button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
      {conversationId ? (
        <div className="social-dm-thread">
          {messages.map(message => (
            <article key={message.id} className="social-card">
              <p className="social-muted">{message.createdAt.replace('T', ' ').replace(/\.\d+Z$/, ' UTC')}</p>
              {message.locked ? (
                <form action="/api/social/messages/unlock" method="post">
                  <p>Paid message · ${message.priceUsd}</p>
                  <input type="hidden" name="messageId" value={message.id} />
                  <button type="submit">Unlock</button>
                </form>
              ) : (
                <p>{plain[message.id] || 'Encrypted message'}</p>
              )}
              {message.attachments.map(id => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    void (async () => {
                      const response = await fetch(`/api/social/messages/blob/${id}`)
                      const armored = await response.text()
                      const bytes = await decryptBytes(armored, keyText, passphrase || undefined)
                      const copy = new Uint8Array(bytes.byteLength)
                      copy.set(bytes)
                      const url = URL.createObjectURL(new Blob([copy]))
                      window.open(url, '_blank', 'noopener')
                    })()
                  }}
                >
                  Open encrypted image
                </button>
              ))}
              <details>
                <summary>Ciphertext</summary>
                <textarea readOnly rows={4} className="font-mono text-xs" value={message.ciphertext} />
              </details>
            </article>
          ))}
          {peer ? (
            <div className="social-form">
              <label>
                Message
                <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={4} />
              </label>
              {selling ? (
                <label>
                  Paid message USD, optional
                  <input value={price} onChange={event => setPrice(event.target.value)} inputMode="decimal" />
                </label>
              ) : null}
              <label>
                Encrypted image, 1 MB max
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={event => event.target.files?.[0] && void attach(event.target.files[0])} />
              </label>
              <button type="button" onClick={() => void send()}>
                Send encrypted message
              </button>
              <form action="/api/social/messages/block" method="post">
                <input type="hidden" name="username" value={peer} />
                <button type="submit">Block</button>
              </form>
              <form action="/api/social/messages/report" method="post" className="social-form">
                <input type="hidden" name="conversationId" value={conversationId} />
                <label>
                  Report with a decrypted excerpt you choose to share
                  <textarea name="excerpt" rows={3} />
                </label>
                <button type="submit">Send report</button>
              </form>
            </div>
          ) : null}
        </div>
      ) : null}
      <noscript>
        <p>Without JavaScript, copy the armored ciphertext and decrypt it with GnuPG. To send, paste a message you already encrypted to both public keys.</p>
      </noscript>
      <p className="social-muted">Signed in as @{me}</p>
    </div>
  )
}
