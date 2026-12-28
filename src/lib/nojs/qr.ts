import { depositQrPayload, qrSvg } from '@/lib/deposit-qr'

// The no-js deposit QR is the inbound address alone. This page has no toggle,
// and a wallet that scanned a payment URI would send without the memo. The
// JavaScript swap screen defaults to the same bare address and can switch to
// Address + amount when the wallet understands payment URIs.
//
// The drawing is built from the module grid. The address never appears in the
// markup, so nothing here is filtered with a tag pattern.
export function inboundQrSvg(address: string): string {
  return qrSvg(depositQrPayload(address))
}
