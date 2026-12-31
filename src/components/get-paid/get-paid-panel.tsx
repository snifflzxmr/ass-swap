'use client'

import { FormEvent, Suspense, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { AddressScan } from '@/components/address-scan'
import { PasteButton } from '@/components/paste-button'
import { Swap } from '@/components/swap/swap'
import { useXmrUsd } from '@/components/pay/use-xmr-usd'
import { useXmrSwapsEnabled } from '@/hooks/use-xmr-swaps'
import { encodeDepositQr } from '@/lib/deposit-qr'
import {
  decodeGetPaidFragment,
  emptyGetPaid,
  encodeGetPaidFragment,
  getPaidAmountError,
  getPaidReady,
  getPaidShareUrl,
  type GetPaidRequest
} from '@/lib/get-paid/request'
import { payAddressError } from '@/lib/pay/invoice'
import { useSetIsPrivateSwap } from '@/store/private-swap-store'
import { useSetPaymentRequest } from '@/store/payment-request-store'
import { useSwapStore } from '@/store/swap-store'

function usdEstimate(amount: string, usd: number | null): string | null {
  if (!usd || !amount.trim()) return null
  const value = Number(amount)
  if (!Number.isFinite(value) || value <= 0) return null
  return (value * usd).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

export function GetPaidPanel() {
  const t = useTranslations('getPaid')
  const usd = useXmrUsd()
  const nativeXmr = useXmrSwapsEnabled()
  const setPrivate = useSetIsPrivateSwap()
  const setRequest = useSetPaymentRequest()
  const [draft, setDraft] = useState<GetPaidRequest>(emptyGetPaid)
  const [ready, setReady] = useState(false)
  const [created, setCreated] = useState(false)
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  const addressError = draft.address.trim() ? payAddressError(draft.address) : null
  const amountError = draft.amount.trim() ? getPaidAmountError(draft.amount) : null
  const share = getPaidReady(draft) && typeof window !== 'undefined' ? getPaidShareUrl(window.location.origin, draft) : ''
  const estimate = usdEstimate(draft.amount, usd)
  const paying = ready && created && getPaidReady(draft)

  useEffect(() => {
    const next = decodeGetPaidFragment(window.location.hash)
    setDraft(next)
    setCreated(getPaidReady(next))
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    const fragment = encodeGetPaidFragment(draft)
    const next = `${window.location.pathname}${window.location.search}${fragment ? `#${fragment}` : ''}`
    window.history.replaceState(null, '', next)
  }, [draft, ready])

  useEffect(() => {
    if (!share) {
      setQr('')
      return
    }
    let cancelled = false
    void encodeDepositQr(share)
      .then(url => {
        if (!cancelled) setQr(url)
      })
      .catch(() => {
        if (!cancelled) setQr('')
      })
    return () => {
      cancelled = true
    }
  }, [share])

  useEffect(() => {
    if (!paying) {
      setRequest(null)
      return
    }
    setRequest(draft)
    // Native THORChain XMR is used only when the server flag and the pool allow it.
    // Until then the Private tab is the route that can pay an XMR address.
    setPrivate(!nativeXmr)
    useSwapStore.getState().setAmountFrom('')
    return () => setRequest(null)
  }, [paying, draft, nativeXmr, setPrivate, setRequest])

  function update(patch: Partial<GetPaidRequest>) {
    setDraft(current => ({ ...current, ...patch }))
    setError('')
  }

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const addressProblem = payAddressError(draft.address)
    if (addressProblem) {
      setError(addressProblem)
      return
    }
    const amountProblem = getPaidAmountError(draft.amount)
    if (amountProblem) {
      setError(amountProblem)
      return
    }
    setError('')
    setCreated(true)
  }

  async function copyLink() {
    if (!share) return
    const ok = await copyText(share)
    setCopied(ok)
    if (ok) window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="mt-6 space-y-6">
      {!paying && (
        <form onSubmit={onCreate} className="bg-modal space-y-4 rounded-2xl border p-4">
          <div>
            <label htmlFor="get-paid-address" className="text-txt-high-contrast mb-2 block text-sm font-medium">
              {t('addressLabel')}
            </label>
            <div className="flex items-start gap-2">
              <textarea
                id="get-paid-address"
                value={draft.address}
                maxLength={120}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={t('addressPlaceholder')}
                onChange={event => update({ address: event.target.value })}
                className="text-txt-high-contrast bg-body min-h-20 w-full rounded-xl border p-3 text-base outline-none"
              />
              <div className="flex flex-col gap-2 pt-1">
                <AddressScan onAddress={address => update({ address })} />
                <PasteButton onPaste={address => update({ address })} />
              </div>
            </div>
            {addressError && <p className="text-lucian mt-2 text-sm">{addressError}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="get-paid-amount" className="text-txt-high-contrast mb-2 block text-sm font-medium">
                {t('amountLabel')}
              </label>
              <input
                id="get-paid-amount"
                value={draft.amount}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                onChange={event => update({ amount: event.target.value })}
                className="text-txt-high-contrast bg-body w-full rounded-xl border p-3 text-base outline-none"
              />
              {amountError && <p className="text-lucian mt-2 text-sm">{amountError}</p>}
              {estimate && <p className="text-txt-label-small mt-2 text-xs">{t('usdEstimate', { usd: estimate })}</p>}
            </div>
            <div>
              <label htmlFor="get-paid-label" className="text-txt-high-contrast mb-2 block text-sm font-medium">
                {t('labelLabel')}
              </label>
              <input
                id="get-paid-label"
                value={draft.label}
                maxLength={80}
                autoComplete="off"
                placeholder={t('labelPlaceholder')}
                onChange={event => update({ label: event.target.value })}
                className="text-txt-high-contrast bg-body w-full rounded-xl border p-3 text-base outline-none"
              />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-lucian text-sm">
              {error}
            </p>
          )}
          <button type="submit" className="bg-green-default rounded-full px-5 py-2.5 text-sm font-semibold text-black">
            {t('create')}
          </button>
        </form>
      )}

      {paying && (
        <>
          <section className="bg-modal space-y-4 rounded-2xl border p-4">
            <h2 className="text-txt-high-contrast text-xl font-semibold">{t('requestTitle')}</h2>
            <p className="text-txt-med-contrast text-sm leading-relaxed">{nativeXmr ? t('payBodyNative') : t('payBodyPrivate')}</p>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-txt-label-small">{t('addressLabel')}</dt>
                <dd className="text-txt-high-contrast mt-1 font-mono break-all">{draft.address.trim()}</dd>
              </div>
              <div>
                <dt className="text-txt-label-small">{t('amountLabel')}</dt>
                <dd className="text-txt-high-contrast mt-1 font-semibold">
                  {draft.amount.trim()} XMR{estimate ? ` · ${estimate}` : ''}
                </dd>
              </div>
              {draft.label.trim() && (
                <div>
                  <dt className="text-txt-label-small">{t('labelLabel')}</dt>
                  <dd className="text-txt-high-contrast mt-1">{draft.label.trim()}</dd>
                </div>
              )}
            </dl>
            {qr && (
              // The QR is a data URL built in this browser from the shareable link.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt={t('qrAlt')} width={280} height={280} className="mx-auto rounded-2xl bg-white p-2" />
            )}
            <p className="text-txt-high-contrast font-mono text-sm break-all">{share}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="bg-green-default rounded-full px-4 py-2 text-sm font-semibold text-black" onClick={() => void copyLink()}>
                {copied ? t('copied') : t('copyLink')}
              </button>
              <button
                type="button"
                className="rounded-full border px-4 py-2 text-sm"
                onClick={() => {
                  setDraft(emptyGetPaid())
                  setCreated(false)
                  setRequest(null)
                }}
              >
                {t('newRequest')}
              </button>
            </div>
            <p className="text-txt-label-small text-xs leading-relaxed">{t('shareHint')}</p>
          </section>
          <section aria-label={t('swapTitle')}>
            <h2 className="text-txt-high-contrast mb-3 text-xl font-semibold">{t('swapTitle')}</h2>
            <Suspense>
              <Swap />
            </Suspense>
          </section>
        </>
      )}
    </div>
  )
}
