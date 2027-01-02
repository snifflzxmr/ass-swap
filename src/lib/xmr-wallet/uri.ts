/** monero: payment URI. Amount is human XMR when present. */
export function moneroReceiveUri(address: string, amount?: string, description?: string): string {
  const dest = address.trim()
  const value = amount?.trim() ?? ''
  const text = description?.trim() ?? ''
  if (!dest) return ''
  const params: string[] = []
  if (value) params.push('tx_amount=' + encodeURIComponent(value))
  if (text) params.push('tx_description=' + encodeURIComponent(text))
  return 'monero:' + dest + (params.length ? '?' + params.join('&') : '')
}

function addressLengthOk(address: string): boolean {
  return address.length === 95 || address.length === 106
}

export function isMoneroReceiveUri(uri: string): boolean {
  const value = uri.trim()
  if (!value.startsWith('monero:')) return false
  const rest = value.slice('monero:'.length)
  const address = rest.split('?')[0] ?? ''
  return addressLengthOk(address)
}

/** Reads a pasted monero: payment request. Returns null for anything else. */
export function parseMoneroUri(input: string): { address: string; amount: string | null; description: string | null } | null {
  const value = input.trim()
  if (!/^monero:/i.test(value)) return null
  const rest = value.slice('monero:'.length)
  const [addressPart, query = ''] = rest.split('?')
  const address = (addressPart ?? '').trim()
  if (!addressLengthOk(address)) return null
  const params = new URLSearchParams(query)
  const amount = params.get('tx_amount')
  return {
    address,
    amount: amount && /^\d+(\.\d{1,12})?$/.test(amount) ? amount : null,
    description: params.get('tx_description')
  }
}
