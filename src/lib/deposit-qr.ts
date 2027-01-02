import { create } from 'qrcode'
import { parseAddressUri } from '@/lib/address-uri'
import { moneroPaymentUri } from '@/lib/xmr-deposit'
import { zanoPaymentUri } from '@/lib/zano-deposit'

// Extra payment-URI schemes that wallets paste into an address field as-is.
// parseAddressUri already covers the chains this site scans for destination input.
const EXTRA_SCHEMES = new Set(['tron', 'xrp', 'ripple', 'solana', 'zano'])

export type DepositQrMode = 'address' | 'amount'

const HUMAN_AMOUNT_SCHEMES: Record<string, { scheme: string; param: string }> = {
  BTC: { scheme: 'bitcoin', param: 'amount' },
  LTC: { scheme: 'litecoin', param: 'amount' },
  BCH: { scheme: 'bitcoincash', param: 'amount' },
  DOGE: { scheme: 'dogecoin', param: 'amount' },
  DASH: { scheme: 'dash', param: 'amount' },
  ZEC: { scheme: 'zcash', param: 'amount' },
  XRP: { scheme: 'xrp', param: 'amt' },
  TRON: { scheme: 'tron', param: 'amount' },
  SOL: { scheme: 'solana', param: 'amount' }
}

const EVM_CHAIN_IDS: Record<string, string | undefined> = {
  ETH: undefined,
  BASE: '8453',
  BSC: '56',
  AVAX: '43114',
  ARB: '42161',
  OP: '10',
  POL: '137'
}

/**
 * Bare address for the default deposit QR. Wallets such as THORWallet paste the
 * scanned text into the address field, so this payload has no `scheme:` prefix
 * and no `?amount=` / query string.
 *
 * Memo, destination tag, and extra-id stay on the deposit screen beside the
 * code. An XRP X-address is still an address, so callers may pass that when
 * the tag has to travel with the scan.
 */
export function depositQrPayload(raw: string): string {
  let text = raw.trim()
  if (!text) return ''

  const zano = zanoAddressFromUri(text)
  if (zano) text = zano
  else text = addressFromPaymentUri(text)

  const at = text.lastIndexOf('@')
  if (at > 0 && /^[0-9]+$/.test(text.slice(at + 1))) text = text.slice(0, at)

  const cut = text.search(/[?#]/)
  if (cut >= 0) text = text.slice(0, cut)

  return text.trim()
}

export function depositPaymentUri(input: {
  chain: string
  address: string
  amount: string
  decimals?: number
  identifier?: string
  memo?: string
}): string | undefined {
  const address = depositQrPayload(input.address)
  const amount = input.amount.trim()
  if (!address || !amount) return

  const chain = input.chain.trim().toUpperCase()
  if (chain === 'XMR') return moneroPaymentUri(address, amount)
  if (chain === 'ZANO') return zanoPaymentUri(address, amount)

  const human = HUMAN_AMOUNT_SCHEMES[chain]
  if (human) {
    const params = new URLSearchParams()
    params.set(human.param, amount)
    if (chain === 'XRP' && input.memo?.trim()) params.set('dt', input.memo.trim())
    return `${human.scheme}:${address}?${params.toString()}`
  }

  if (chain in EVM_CHAIN_IDS) {
    const wei = amountToBaseUnits(amount, input.decimals ?? 18)
    if (!wei) return
    const chainId = EVM_CHAIN_IDS[chain]
    const target = chainId ? `${address}@${chainId}` : address
    return `ethereum:${target}?value=${wei}`
  }

  if (chain === 'GAIA') {
    const uatom = amountToBaseUnits(amount, input.decimals ?? 6)
    return uatom ? `cosmos:${address}?amount=${uatom}` : undefined
  }

  if (chain === 'THOR' || chain === 'MAYA') {
    const base = amountToBaseUnits(amount, input.decimals ?? 8)
    if (!base) return
    const denom = denomFromIdentifier(input.identifier, chain)
    const scheme = chain === 'MAYA' ? 'maya' : 'thorchain'
    return `${scheme}:${address}?amount=${base}&denom=${denom}`
  }
}

export function depositQrText(address: string, mode: DepositQrMode, paymentUri?: string): string {
  if (mode === 'amount' && paymentUri?.trim()) return paymentUri.trim()
  return depositQrPayload(address)
}

// Built from the module grid so a privacy browser that blocks canvas readback
// cannot blank or scramble the deposit QR. The canvas PNG exporter draws the
// modules and then reads the bitmap back, which those browsers poison.
export function qrSvg(text: string): string {
  const symbol = create(text, { errorCorrectionLevel: 'M' })
  const count = symbol.modules.size
  const margin = 1
  const dim = count + margin * 2
  const cells: string[] = []
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (!symbol.modules.get(row, col)) continue
      cells.push(`<rect x="${col + margin}" y="${row + margin}" width="1" height="1"/>`)
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff"/><g fill="#141414">${cells.join('')}</g></svg>`
}

export function qrSvgDataUrl(text: string): string {
  const payload = text.trim()
  if (!payload) throw new Error('QR payload is missing.')
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(payload))}`
}

export async function depositQrDataUrl(address: string): Promise<string> {
  return encodeDepositQr(depositQrPayload(address))
}

export async function encodeDepositQr(payload: string): Promise<string> {
  const text = payload.trim()
  if (!text) throw new Error('Deposit address is missing.')
  return qrSvgDataUrl(text)
}

function addressFromPaymentUri(text: string): string {
  const parsed = parseAddressUri(text).address.trim()
  if (parsed !== text) return parsed

  const colon = text.indexOf(':')
  if (colon <= 0 || text.includes('://')) return text
  const scheme = text.slice(0, colon).toLowerCase()
  if (!EXTRA_SCHEMES.has(scheme)) return text
  const rest = text.slice(colon + 1)
  const address = (rest.split('?')[0]?.split('#')[0] ?? '').replace(/^\/\//, '').trim()
  return address || text
}

// zano:action=send&address=<address>&amount=<amount>
function zanoAddressFromUri(text: string): string | undefined {
  if (!text.toLowerCase().startsWith('zano:')) return
  const body = text.slice(text.indexOf(':') + 1)
  const query = body.includes('?') ? body.slice(body.indexOf('?') + 1) : body
  const address = new URLSearchParams(query).get('address')?.trim()
  return address || undefined
}

function amountToBaseUnits(amount: string, decimals: number): string | undefined {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 24) return
  if (!/^\d+(\.\d+)?$/.test(amount)) return
  const [whole, fraction = ''] = amount.split('.')
  if (fraction.length > decimals) return
  const digits = `${whole}${fraction.padEnd(decimals, '0')}`.replace(/^0+(?=\d)/, '')
  return digits || '0'
}

function denomFromIdentifier(identifier: string | undefined, chain: string): string {
  const ticker = identifier?.split('.')[1]?.split('-')[0]?.trim().toLowerCase()
  if (ticker) return ticker
  return chain === 'MAYA' ? 'cacao' : 'rune'
}
