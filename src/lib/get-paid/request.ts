import { payAddressError, payNote } from '@/lib/pay/invoice'
import { xmrToPico } from '@/lib/pay/check-tx-key'

// Stateless Monero payment request. The address, amount, and label live after
// #, so this server never receives them. The fragment is not a secret: anyone
// with the link can pay the named address.

export const GET_PAID_LABEL_MAX = 80

export type GetPaidRequest = {
  address: string
  amount: string
  label: string
}

export function emptyGetPaid(): GetPaidRequest {
  return { address: '', amount: '', label: '' }
}

export function getPaidAmountError(amount: string): string | null {
  const value = amount.trim()
  if (!value) return 'Enter an amount in XMR.'
  if (xmrToPico(value) === null) return 'Enter an amount in XMR with up to 12 decimal places.'
  if (xmrToPico(value) === 0n) return 'Enter an amount greater than zero.'
  return null
}

export function getPaidReady(request: GetPaidRequest): boolean {
  return payAddressError(request.address) === null && getPaidAmountError(request.amount) === null
}

export function encodeGetPaidFragment(request: GetPaidRequest): string {
  const params = new URLSearchParams()
  if (request.address.trim()) params.set('a', request.address.trim())
  if (request.amount.trim()) params.set('x', request.amount.trim())
  const label = payNote(request.label).slice(0, GET_PAID_LABEL_MAX)
  if (label) params.set('n', label)
  return params.toString()
}

export function decodeGetPaidFragment(fragment: string): GetPaidRequest {
  const raw = fragment.startsWith('#') ? fragment.slice(1) : fragment
  const params = new URLSearchParams(raw)
  return {
    address: (params.get('a') ?? '').trim(),
    amount: (params.get('x') ?? '').trim(),
    label: payNote(params.get('n') ?? '').slice(0, GET_PAID_LABEL_MAX)
  }
}

export function getPaidShareUrl(origin: string, request: GetPaidRequest): string {
  const fragment = encodeGetPaidFragment(request)
  const base = `${origin.replace(/\/$/, '')}/get-paid`
  return fragment ? `${base}#${fragment}` : base
}

export function getPaidCarriesSecret(url: string): boolean {
  const lower = url.toLowerCase()
  return (
    lower.includes('secret') ||
    lower.includes('viewkey') ||
    lower.includes('view_key') ||
    lower.includes('spend') ||
    lower.includes('seed') ||
    lower.includes('mnemonic') ||
    lower.includes('txkey') ||
    lower.includes('tx_key') ||
    lower.includes('apikey') ||
    lower.includes('api_key')
  )
}
