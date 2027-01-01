import fallbackBook from './fallback-book.json' with { type: 'json' }
import { BOOK_TICKER, coinFromBookTicker, type AtomicCoin } from '@/lib/atomic/pairs'

export const PUBLIC_ORDERBOOK_URL = 'https://orderbook.basicswapdex.com/orderbook.json'
export const PUBLIC_SUMMARY_URL = 'https://orderbook.basicswapdex.com/plain/summary.json'

export type BookOffer = {
  id: string
  makerSends: AtomicCoin
  makerWants: AtomicCoin
  amountFrom: number
  amountTo: number
  minBid: number
  rate: number
  maker: string
  expiresAt: number
  postedAt: number
  swapType: number
  autoAccept: boolean
  partialFills: boolean
  networks: string[]
  local?: boolean
}

export type OrderBookSnapshot = {
  source: 'live' | 'fallback'
  updatedAt: string
  timestamp: number
  activeOffers: number
  offers: BookOffer[]
}

type RawOffer = {
  msg_id?: string
  timestamp?: number
  coin_from?: string
  coin_to?: string
  amount_from_str?: string
  amount_to_str?: string
  min_bid_amount_str?: string
  swap_type?: number
  amount_negotiable?: boolean
  auto_accept_type?: number
  time_valid?: number
  rate?: number
  addr_from?: string
  seen_on?: string[]
}

type RawBook = {
  timestamp?: number
  updated_at?: string
  active_offers?: number
  offers?: RawOffer[]
}

function asNumber(value: string | number | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string') return 0
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function truncateMaker(address: string): string {
  if (address.length <= 12) return address
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

export function swapMethodLabel(swapType: number): string {
  if (swapType === 7) return 'Contract escrow'
  if (swapType === 5) return 'Adaptor signature'
  return `Swap type ${swapType}`
}

export function parseOffer(raw: RawOffer, now: number, requireLive: boolean): BookOffer | null {
  const makerSends = raw.coin_from ? coinFromBookTicker(raw.coin_from) : null
  const makerWants = raw.coin_to ? coinFromBookTicker(raw.coin_to) : null
  if (!makerSends || !makerWants || makerSends === makerWants) return null
  if (!raw.msg_id || !raw.addr_from) return null

  const postedAt = raw.timestamp ?? 0
  const validFor = raw.time_valid ?? 0
  const expiresAt = postedAt + validFor
  if (requireLive && expiresAt <= now) return null

  const amountFrom = asNumber(raw.amount_from_str)
  const amountTo = asNumber(raw.amount_to_str)
  if (amountFrom <= 0 || amountTo <= 0) return null

  return {
    id: raw.msg_id,
    makerSends,
    makerWants,
    amountFrom,
    amountTo,
    minBid: asNumber(raw.min_bid_amount_str) || amountFrom,
    rate: raw.rate && raw.rate > 0 ? raw.rate : amountTo / amountFrom,
    maker: raw.addr_from,
    expiresAt,
    postedAt,
    swapType: raw.swap_type ?? 0,
    autoAccept: (raw.auto_accept_type ?? 0) > 0,
    partialFills: raw.amount_negotiable !== false,
    networks: raw.seen_on ?? []
  }
}

export function parseOrderBook(raw: RawBook, source: 'live' | 'fallback', now = Math.floor(Date.now() / 1000)): OrderBookSnapshot {
  const timestamp = raw.timestamp ?? now
  const requireLive = source === 'live'
  const offers = (raw.offers ?? [])
    .map(offer => parseOffer(offer, now, requireLive))
    .filter((offer): offer is BookOffer => offer !== null)

  return {
    source,
    updatedAt: raw.updated_at ?? new Date(timestamp * 1000).toISOString(),
    timestamp,
    activeOffers: raw.active_offers ?? offers.length,
    offers
  }
}

export function fallbackSnapshot(): OrderBookSnapshot {
  return parseOrderBook(fallbackBook as RawBook, 'fallback')
}

export function offersForTaker(offers: BookOffer[], send: AtomicCoin, receive: AtomicCoin): BookOffer[] {
  return offers
    .filter(offer => offer.makerSends === receive && offer.makerWants === send)
    .sort((a, b) => {
      const aRate = a.amountFrom / a.amountTo
      const bRate = b.amountFrom / b.amountTo
      return bRate - aRate
    })
}

export function formatAmount(value: number, coin: AtomicCoin): string {
  const digits = coin === 'XMR' ? 4 : coin === 'BTC' || coin === 'ETH' ? 6 : coin === 'LTC' ? 4 : 2
  return value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
}

export function formatRate(offer: BookOffer): string {
  const receivePerSend = offer.amountFrom / offer.amountTo
  const digits = offer.makerSends === 'XMR' ? 4 : 6
  const rounded = receivePerSend.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
  return `1 ${offer.makerWants} = ${rounded} ${offer.makerSends}`
}

export function timeLeftLabel(expiresAt: number, now = Math.floor(Date.now() / 1000)): string {
  const seconds = expiresAt - now
  if (seconds <= 0) return 'expired'
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h`
  return `${Math.round(seconds / 86400)}d`
}

export function bookTicker(coin: AtomicCoin): string {
  return BOOK_TICKER[coin]
}

export async function fetchPublicOrderBook(signal?: AbortSignal): Promise<OrderBookSnapshot> {
  const response = await fetch(PUBLIC_ORDERBOOK_URL, {
    signal,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer'
  })
  if (!response.ok) throw new Error(`Order book returned ${response.status}`)
  const raw = (await response.json()) as RawBook
  return parseOrderBook(raw, 'live')
}
