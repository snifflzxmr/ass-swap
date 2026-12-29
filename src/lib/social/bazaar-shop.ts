import { ONION_HOST_DEFAULT } from '@/lib/onion'

const CLEAR_HOSTS = new Set(['www.leprechaunswap.io', 'leprechaunswap.io'])
const MARKET_HOST = 'market.leprechaunswap.io'
const ONION_HOST = ONION_HOST_DEFAULT

export const BAZAAR_SHOP_ERROR =
  'Paste a Leprechaun Bazaar link, such as https://www.leprechaunswap.io/bazaar/seller/yourname.'

function bazaarPath(pathname: string): boolean {
  return pathname === '/bazaar' || pathname.startsWith('/bazaar/')
}

/** Normalize a pasted Bazaar shop URL, or return null when it is not an allowed Bazaar link. Empty clears the field. */
export function normalizeBazaarShopUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value) return ''
  if (value.length > 300) return null
  if (/[\u0000-\u001f\u007f\s<>"'\\]/.test(value)) return null
  if (/^(javascript|data|vbscript|file|blob):/i.test(value)) return null

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.username || url.password) return null
  if (url.port && url.port !== '80' && url.port !== '443') return null

  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  const path = url.pathname.replace(/\/{2,}/g, '/')
  if (path.includes('/../') || path.endsWith('/..') || path.includes('/./')) return null

  if (host === ONION_HOST) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (!bazaarPath(path)) return null
    url.protocol = 'http:'
  } else if (CLEAR_HOSTS.has(host) || host === MARKET_HOST) {
    if (url.protocol !== 'https:') return null
    if (host === MARKET_HOST) {
      if (path === '/chat' || path.startsWith('/chat/')) return null
    } else if (!bazaarPath(path)) {
      return null
    }
  } else {
    return null
  }

  url.hostname = host
  url.hash = ''
  url.username = ''
  url.password = ''
  if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) url.port = ''
  let normalized = url.toString()
  if (normalized.endsWith('/') && path !== '/' && path !== '/bazaar') normalized = normalized.slice(0, -1)
  return normalized
}
