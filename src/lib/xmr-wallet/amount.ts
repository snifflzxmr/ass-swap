// Monero amounts are piconero: 1 XMR = 1e12 atomic units.

export const PICONERO = 1_000_000_000_000n

export function formatXmr(amount: bigint | number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return '0'
  const value = typeof amount === 'bigint' ? amount : BigInt(amount)
  const negative = value < 0n
  const abs = negative ? -value : value
  const whole = abs / PICONERO
  const frac = abs % PICONERO
  const fracText = frac.toString().padStart(12, '0').replace(/0+$/, '')
  const text = fracText ? `${whole.toString()}.${fracText}` : whole.toString()
  return negative ? `-${text}` : text
}

export function parseXmrAmount(input: string): bigint | null {
  const value = input.trim()
  if (!value) return null
  if (!/^\d+(\.\d{1,12})?$/.test(value)) return null
  const [whole, frac = ''] = value.split('.')
  const atomic = BigInt(whole) * PICONERO + BigInt((frac + '000000000000').slice(0, 12))
  return atomic
}
