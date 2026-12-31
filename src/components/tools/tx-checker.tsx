'use client'

import { FormEvent, useState } from 'react'
import { checkTxKey, isTxid, picoToXmr, type PayPublicTx } from '@/lib/pay/check-tx-key'
import { checkPaymentProof, proofLooksLikeReserveOrSpend } from '@/lib/tools/tx-proof'
import { ToolkitHow } from '@/components/tools/toolkit-how'
import { ToolkitNotice } from '@/components/tools/toolkit-notice'

type Mode = 'txkey' | 'proof'

async function fetchPublicTx(txid: string): Promise<PayPublicTx> {
  const response = await fetch('/api/tools/tx', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ txid })
  })
  const body = (await response.json().catch(() => null)) as PayPublicTx & { error?: string }
  if (!response.ok) throw new Error(body?.error || 'The network did not answer.')
  return body
}

export function TxChecker() {
  const [mode, setMode] = useState<Mode>('txkey')
  const [txid, setTxid] = useState('')
  const [txKey, setTxKey] = useState('')
  const [address, setAddress] = useState('')
  const [proof, setProof] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ ok: boolean; received: string; confirmations: number; inPool: boolean; detail: string } | null>(null)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setResult(null)
    const id = txid.trim().toLowerCase()
    if (!isTxid(id)) {
      setError('Paste a 64 character transaction id.')
      return
    }
    setBusy(true)
    try {
      const tx = await fetchPublicTx(id)
      if (mode === 'txkey') {
        const checked = checkTxKey({ tx, txKey, address })
        if ('error' in checked) {
          setError(checked.error === 'bad-key' ? 'That transaction key is not valid.' : checked.error === 'bad-address' ? 'Paste a mainnet standard address or subaddress.' : 'That transaction could not be read.')
          return
        }
        const received = picoToXmr(checked.receivedPico)
        setResult({
          ok: checked.receivedPico > 0n,
          received,
          confirmations: checked.confirmations,
          inPool: checked.inPool,
          detail: checked.receivedPico > 0n ? 'This transaction key matches a payment to that address.' : 'This key does not show a payment to that address.'
        })
        return
      }
      const other = proofLooksLikeReserveOrSpend(proof)
      if (other === 'reserve') {
        setError('A reserve proof names key images and needs wallet-side data this page does not collect. Use the official wallet to check a reserve proof.')
        return
      }
      if (other === 'spend') {
        setError('A spend proof needs the ring members of that transaction. This page checks payment proofs and transaction keys. Use the official wallet to check a spend proof.')
        return
      }
      const checked = checkPaymentProof({ tx, address, proof, message })
      if ('error' in checked) {
        setError(checked.error === 'bad-address' ? 'Paste a mainnet standard address or subaddress.' : 'That proof does not match this transaction and address.')
        return
      }
      setResult({
        ok: checked.receivedPico > 0n,
        received: checked.received,
        confirmations: checked.confirmations,
        inPool: checked.inPool,
        detail: `${checked.kind} matches. Amount received: ${checked.received} XMR.`
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The check failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <ToolkitNotice>
        <p>
          <strong className="text-txt-high-contrast">This page never asks for a seed phrase or a private spend key.</strong> A transaction key or a
          payment proof is enough to check a payment. Those secrets stay in this browser. The server is asked only for the public transaction by its id.
        </p>
      </ToolkitNotice>
      <ToolkitHow
        summary={
          <p>Paste a transaction id, the recipient address, and either the transaction key or an OutProof/InProof. The browser checks whether that payment reached the address. This page never asks for a seed or a spend key.</p>
        }
        details={
          <>
            <p>The page asks this site only for the public transaction with that id. The transaction key, address, and proof stay in the browser. The check uses the same payment math as a Monero wallet’s transaction-key check.</p>
            <p>A matching result shows the amount received and the confirmations. A reserve proof or a spend proof is not checked here. Those need wallet-side data this page does not collect.</p>
            <p>The Monero node that answers the public lookup can see the transaction id. This page does not hide that id from the node.</p>
          </>
        }
      />

      <div className="flex flex-wrap gap-2">
        <button type="button" className={`rounded-full border px-4 py-2 text-sm ${mode === 'txkey' ? 'border-menu-gold' : ''}`} onClick={() => setMode('txkey')}>
          Transaction key
        </button>
        <button type="button" className={`rounded-full border px-4 py-2 text-sm ${mode === 'proof' ? 'border-menu-gold' : ''}`} onClick={() => setMode('proof')}>
          OutProof / InProof
        </button>
      </div>

      <form onSubmit={event => void onSubmit(event)} className="bg-modal space-y-4 rounded-2xl border p-4">
        <label className="block text-sm font-medium text-txt-high-contrast" htmlFor="tools-txid">
          Transaction id
        </label>
        <input
          id="tools-txid"
          value={txid}
          onChange={event => setTxid(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="text-txt-high-contrast bg-body w-full rounded-xl border p-3 font-mono text-base outline-none"
        />
        <label className="block text-sm font-medium text-txt-high-contrast" htmlFor="tools-address">
          Recipient address
        </label>
        <textarea
          id="tools-address"
          value={address}
          onChange={event => setAddress(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="text-txt-high-contrast bg-body min-h-20 w-full rounded-xl border p-3 font-mono text-base outline-none"
        />
        {mode === 'txkey' ? (
          <>
            <label className="block text-sm font-medium text-txt-high-contrast" htmlFor="tools-txkey">
              Transaction key
            </label>
            <textarea
              id="tools-txkey"
              value={txKey}
              onChange={event => setTxKey(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="text-txt-high-contrast bg-body min-h-20 w-full rounded-xl border p-3 font-mono text-base outline-none"
            />
          </>
        ) : (
          <>
            <label className="block text-sm font-medium text-txt-high-contrast" htmlFor="tools-proof">
              Proof string
            </label>
            <textarea
              id="tools-proof"
              value={proof}
              onChange={event => setProof(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="text-txt-high-contrast bg-body min-h-28 w-full rounded-xl border p-3 font-mono text-sm outline-none"
            />
            <label className="block text-sm font-medium text-txt-high-contrast" htmlFor="tools-message">
              Message (optional, must match the proof)
            </label>
            <input
              id="tools-message"
              value={message}
              onChange={event => setMessage(event.target.value)}
              autoComplete="off"
              className="text-txt-high-contrast bg-body w-full rounded-xl border p-3 text-base outline-none"
            />
          </>
        )}
        <button type="submit" disabled={busy} className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-60">
          {busy ? 'Checking…' : 'Check payment'}
        </button>
        {error ? (
          <p role="alert" className="text-lucian text-sm">
            {error}
          </p>
        ) : null}
        {result ? (
          <div role="status" className="space-y-2 rounded-2xl border p-4">
            <p className="text-txt-high-contrast text-lg font-semibold">{result.ok ? 'Payment found' : 'No payment to that address'}</p>
            <p className="text-sm">{result.detail}</p>
            <p className="text-sm">Received: {result.received} XMR</p>
            <p className="text-sm">{result.inPool ? 'Still in the transaction pool' : `${result.confirmations} confirmations`}</p>
          </div>
        ) : null}
      </form>
    </div>
  )
}
