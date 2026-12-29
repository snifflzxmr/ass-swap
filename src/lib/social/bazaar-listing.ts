import { LISTING_ID_RE } from '@/lib/bazaar/flags'
import { getListing } from '@/lib/bazaar/service'
import { ONION_HOST_DEFAULT } from '@/lib/onion'

const CLEAR_HOSTS = new Set(['www.leprechaunswap.io', 'leprechaunswap.io'])
const MARKET_HOST = 'market.leprechaunswap.io'
const ONION_HOST = ONION_HOST_DEFAULT
const LISTING_URL_RE = /https?:\/\/[^\s<>"'`]+/gi

export type BazaarListingRef = {
  id: string
  href: string
}

export type BazaarListingPreview = {
  id: string
  title: string
  priceXmr: string
  href: string
  imageHref: string | null
}

function localHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app')
}

function listingIdFromPath(pathname: string, marketHost: boolean): string | null {
  const path = pathname.replace(/\/+$/, '') || '/'
  const match = marketHost ? /^\/listing\/(lst_[a-z0-9]+)$/.exec(path) : /^\/bazaar\/listing\/(lst_[a-z0-9]+)$/.exec(path)
  const id = match?.[1] ?? ''
  return LISTING_ID_RE.test(id) ? id : null
}

/** Accept only a Leprechaun Bazaar listing URL and return its id plus a normalized href. */
export function parseBazaarListingUrl(raw: string): BazaarListingRef | null {
  const value = raw.trim().replace(/[),.;!?]+$/, '')
  if (!value || value.length > 400) return null
  if (/[\u0000-\u001f\u007f\s<>"'\\]/.test(value)) return null
  if (/^(javascript|data|vbscript|file|blob):/i.test(value)) return null

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.username || url.password) return null
  if (url.port && url.port !== '80' && url.port !== '443' && url.port !== '3000') return null

  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  const market = host === MARKET_HOST
  const id = listingIdFromPath(url.pathname, market)
  if (!id) return null

  if (host === ONION_HOST) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    url.protocol = 'http:'
  } else if (CLEAR_HOSTS.has(host) || market) {
    if (url.protocol !== 'https:') return null
  } else if (localHost(host)) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  } else {
    return null
  }

  url.hostname = host
  url.hash = ''
  url.search = ''
  url.username = ''
  url.password = ''
  if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && (url.port === '80' || url.port === ''))) {
    url.port = ''
  }
  return { id, href: url.toString().replace(/\/$/, '') }
}

export function listingIdsInText(body: string): BazaarListingRef[] {
  const found: BazaarListingRef[] = []
  const seen = new Set<string>()
  for (const match of body.match(LISTING_URL_RE) ?? []) {
    const parsed = parseBazaarListingUrl(match)
    if (!parsed || seen.has(parsed.id)) continue
    seen.add(parsed.id)
    found.push(parsed)
  }
  return found
}

export function shareIntentPath(listingUrl: string): string | null {
  const parsed = parseBazaarListingUrl(listingUrl)
  if (!parsed) return null
  return `/social/share?url=${encodeURIComponent(parsed.href)}`
}

export function shareComposerText(listingUrl: string): string | null {
  const parsed = parseBazaarListingUrl(listingUrl)
  if (!parsed) return null
  return `Looking at this on Leprechaun Bazaar:\n${parsed.href}`
}

export async function listingPreviewForBody(body: string): Promise<BazaarListingPreview | null> {
  for (const ref of listingIdsInText(body)) {
    const listing = await getListing(ref.id)
    if (!listing) continue
    return {
      id: listing.id,
      title: listing.title,
      priceXmr: listing.priceXmr,
      href: ref.href,
      imageHref: listing.image ? `/api/bazaar/listings/${listing.id}/cover` : null
    }
  }
  return null
}
