/** monero: payment URI. Amount is human XMR when present. */
export function moneroReceiveUri(address: string, amount?: string): string {
  const dest = address.trim()
  const value = amount?.trim() ?? ''
  if (!dest) return ''
  if (!value) return `monero:${dest}`
  return `monero:${dest}?tx_amount=${encodeURIComponent(value)}`
}

export function isMoneroReceiveUri(uri: string): boolean {
  const value = uri.trim()
  if (!value.startsWith('monero:')) return false
  const rest = value.slice('monero:'.length)
  const address = rest.split('?')[0] ?? ''
  return address.length === 95 || address.length === 106
}
