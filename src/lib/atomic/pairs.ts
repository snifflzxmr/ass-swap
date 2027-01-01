export const ATOMIC_COINS = ['BTC', 'XMR', 'LTC', 'ETH', 'USDT0', 'USDC'] as const
export type AtomicCoin = (typeof ATOMIC_COINS)[number]

export type AtomicPair = {
  send: AtomicCoin
  receive: AtomicCoin
  label: string
}

// BasicSwap tickers on the public markets snapshot. USDT0 and USDC are the
// Stable and Arc deployments BasicSwap lists, not Ethereum ERC-20 wrappers.
export const BOOK_TICKER: Record<AtomicCoin, string> = {
  BTC: 'BTC',
  XMR: 'XMR',
  LTC: 'LTC',
  ETH: 'ETH',
  USDT0: 'USDT0_STABLE',
  USDC: 'USDC_ARC'
}

export const COIN_LABEL: Record<AtomicCoin, string> = {
  BTC: 'Bitcoin',
  XMR: 'Monero',
  LTC: 'Litecoin',
  ETH: 'Ether',
  USDT0: 'USDT0',
  USDC: 'USDC'
}

export const COIN_NETWORK: Record<AtomicCoin, string> = {
  BTC: 'Bitcoin',
  XMR: 'Monero',
  LTC: 'Litecoin',
  ETH: 'Ethereum',
  USDT0: 'Stable',
  USDC: 'Arc'
}

export const ATOMIC_PAIRS: AtomicPair[] = [
  { send: 'BTC', receive: 'XMR', label: 'BTC → XMR' },
  { send: 'XMR', receive: 'BTC', label: 'XMR → BTC' },
  { send: 'LTC', receive: 'XMR', label: 'LTC → XMR' },
  { send: 'XMR', receive: 'LTC', label: 'XMR → LTC' },
  { send: 'ETH', receive: 'XMR', label: 'ETH → XMR' },
  { send: 'XMR', receive: 'ETH', label: 'XMR → ETH' },
  { send: 'USDT0', receive: 'XMR', label: 'USDT0 → XMR' },
  { send: 'XMR', receive: 'USDT0', label: 'XMR → USDT0' },
  { send: 'USDC', receive: 'XMR', label: 'USDC → XMR' },
  { send: 'XMR', receive: 'USDC', label: 'XMR → USDC' }
]

export function coinFromBookTicker(ticker: string): AtomicCoin | null {
  const found = ATOMIC_COINS.find(coin => BOOK_TICKER[coin] === ticker)
  return found ?? null
}

export function pairKey(send: AtomicCoin, receive: AtomicCoin): string {
  return `${send}-${receive}`
}

export function isAtomicCoin(value: string): value is AtomicCoin {
  return (ATOMIC_COINS as readonly string[]).includes(value)
}
