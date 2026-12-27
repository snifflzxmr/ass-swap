import { parseAddressUri } from '@/lib/address-uri'

// Extra payment-URI schemes that wallets paste into an address field as-is.
// parseAddressUri already covers the chains this site scans for destination input.
const EXTRA_SCHEMES = new Set(['tron', 'xrp', 'ripple', 'solana', 'zano'])

/**
 * Payload for a swap deposit QR. Wallets such as THORWallet paste the scanned
 * text into the address field, so the code is the trimmed address alone: no
 * `scheme:` prefix and no `?amount=` / query string.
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

export async function depositQrDataUrl(address: string): Promise<string> {
  const payload = depositQrPayload(address)
  if (!payload) throw new Error('Deposit address is missing.')
  const { toDataURL } = await import('qrcode')
  return toDataURL(payload, { margin: 1, errorCorrectionLevel: 'M', width: 280 })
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
