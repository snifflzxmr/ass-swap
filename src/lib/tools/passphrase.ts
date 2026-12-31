export type PassphraseScore = {
  bits: number
  label: 'empty' | 'weak' | 'fair' | 'strong'
  warning: string | null
}

const COMMON = new Set(['password', 'password123', '12345678', 'qwertyui', 'letmein1', 'monero', 'bitcoin1'])

export function scorePassphrase(value: string): PassphraseScore {
  const text = value.normalize('NFKC')
  if (!text) return { bits: 0, label: 'empty', warning: 'Enter a passphrase.' }
  let alphabet = 0
  if (/[a-z]/.test(text)) alphabet += 26
  if (/[A-Z]/.test(text)) alphabet += 26
  if (/[0-9]/.test(text)) alphabet += 10
  if (/[^A-Za-z0-9]/.test(text)) alphabet += 33
  const bits = Math.round(text.length * Math.log2(Math.max(alphabet, 2)))
  const lower = text.toLowerCase()
  if (COMMON.has(lower) || text.length < 10 || bits < 50) {
    return { bits, label: 'weak', warning: 'This passphrase is easy to guess. Use a longer phrase, or confirm you still want to use it.' }
  }
  if (bits < 70) return { bits, label: 'fair', warning: 'A longer passphrase would be harder to guess.' }
  return { bits, label: 'strong', warning: null }
}
