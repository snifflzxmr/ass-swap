import { create } from 'qrcode'
import { depositQrPayload } from '@/lib/deposit-qr'

// The no-js deposit QR is the inbound address alone. This page has no toggle,
// and a wallet that scanned a payment URI would send without the memo. The
// JavaScript swap screen defaults to the same bare address and can switch to
// Address + amount when the wallet understands payment URIs.
//
// The drawing is built from the module grid. The address never appears in the
// markup, so nothing here is filtered with a tag pattern.
export function inboundQrSvg(address: string): string {
  const symbol = create(depositQrPayload(address), { errorCorrectionLevel: 'M' })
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
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff"/><g fill="#06110d">${cells.join('')}</g></svg>`
}
