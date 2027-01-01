import { PRIMARY_HOST, SUBDOMAIN_ROUTES } from '@/config'
import { APEX_HOST } from '@/lib/nostr-nip05'
import { hostnameIsOnion, onionHost, onionUrl, visitorHostname } from '@/lib/onion'

// Production section hosts. Path-based routes stay on preview, localhost, and
// the onion mirror. Preview routing is opted in with ?__subdomain=<name>.

export const PREVIEW_SUBDOMAIN_PARAM = '__subdomain'

export type SubdomainRoute = (typeof SUBDOMAIN_ROUTES)[number]

const ROUTE_BY_HOST = new Map<string, SubdomainRoute>(SUBDOMAIN_ROUTES.map(route => [route.host, route]))
const ROUTE_BY_NAME = new Map<string, SubdomainRoute>(SUBDOMAIN_ROUTES.map(route => [route.name, route]))
const ROUTES_BY_PATH = [...SUBDOMAIN_ROUTES].sort((a, b) => b.path.length - a.path.length)

const SHARED_EXACT = new Set([
  '/robots.txt',
  '/sitemap.xml',
  '/favicon.ico',
  '/widget.js',
  '/embed.js',
  '/llms.txt',
  '/llms-full.md',
  '/llms-full.txt',
  '/AGENTS.md',
  '/auth.md',
  '/pricing.md',
  '/openapi.json',
  '/agents.json',
  '/developers/llms.txt',
  '/build-manifest.json'
])

const PRIMARY_PREFIXES = [
  '/about',
  '/contact',
  '/faq',
  '/leprechaun',
  '/monero',
  '/nojs',
  '/privacy',
  '/privacy-proof',
  '/tools',
  '/swap',
  '/terms',
  '/widget',
  '/get-paid',
  '/embed',
  '/tcy',
  '/thorname',
  '/memo',
  '/pool',
  '/bond',
  '/atomic'
]

export function subdomainRouteByHost(host: string): SubdomainRoute | undefined {
  return ROUTE_BY_HOST.get(host)
}

export function subdomainRouteByName(name: string): SubdomainRoute | undefined {
  return ROUTE_BY_NAME.get(name)
}

function barePath(pathname: string): string {
  return pathname.endsWith('.md') ? pathname.slice(0, -3) : pathname
}

export function subdomainRouteForPath(pathname: string): SubdomainRoute | undefined {
  const path = barePath((pathname.split('?')[0] ?? pathname).split('#')[0] ?? pathname)
  return ROUTES_BY_PATH.find(route => path === route.path || path.startsWith(`${route.path}/`))
}

export function isProductionSiteHost(host: string): boolean {
  return host === PRIMARY_HOST || host === APEX_HOST || ROUTE_BY_HOST.has(host)
}

export function previewOverrideAllowed(host: string, vercelEnv = process.env.VERCEL_ENV): boolean {
  if (vercelEnv === 'production') return false
  if (isProductionSiteHost(host) || hostnameIsOnion(host)) return false
  return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app')
}

export function previewSubdomainName(input: {
  host: string
  searchParams?: URLSearchParams | null
  cookieHeader?: string | null
  vercelEnv?: string
}): string | null {
  if (!previewOverrideAllowed(input.host, input.vercelEnv)) return null
  // Query only. A cookie would keep the override after the tester opens /faq
  // and would redirect that path onto itself.
  const fromQuery = input.searchParams?.get(PREVIEW_SUBDOMAIN_PARAM)?.trim().toLowerCase() ?? ''
  return fromQuery && ROUTE_BY_NAME.has(fromQuery) ? fromQuery : null
}

export function effectiveRoutingHost(input: {
  hostHeader?: string | null
  forwardedHostHeader?: string | null
  onionHeader?: string | null
  fallbackHostname?: string
  searchParams?: URLSearchParams | null
  cookieHeader?: string | null
  vercelEnv?: string
}): { requestHost: string; routingHost: string; previewName: string | null } {
  const requestHost =
    visitorHostname(input.hostHeader, input.forwardedHostHeader, input.onionHeader) ||
    (input.fallbackHostname ?? '').replace(/\.$/, '').toLowerCase()
  const previewName = previewSubdomainName({
    host: requestHost,
    searchParams: input.searchParams,
    cookieHeader: input.cookieHeader,
    vercelEnv: input.vercelEnv
  })
  if (previewName) {
    const route = ROUTE_BY_NAME.get(previewName)
    if (route) return { requestHost, routingHost: route.host, previewName }
  }
  return { requestHost, routingHost: requestHost, previewName: null }
}

function splitPath(path: string): { pathname: string; search: string; hash: string } {
  const hashIndex = path.indexOf('#')
  const hash = hashIndex >= 0 ? path.slice(hashIndex) : ''
  const withoutHash = hashIndex >= 0 ? path.slice(0, hashIndex) : path
  const queryIndex = withoutHash.indexOf('?')
  const search = queryIndex >= 0 ? withoutHash.slice(queryIndex) : ''
  const pathname = (queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash) || '/'
  return { pathname, search, hash }
}

export function publicPathFor(internalPath: string, route: SubdomainRoute): string {
  const { pathname, search, hash } = splitPath(internalPath)
  let pub = pathname
  if (pathname === route.path) pub = '/'
  else if (pathname.startsWith(`${route.path}/`)) pub = pathname.slice(route.path.length)
  else if (pathname === `${route.path}.md`) pub = '/index.md'
  else if (pathname.startsWith(`${route.path}/`) === false && pathname.endsWith('.md') && barePath(pathname) === route.path) pub = '/index.md'
  return `${pub}${search}${hash}`
}

export function internalPathFor(publicPath: string, route: SubdomainRoute): string {
  const { pathname, search, hash } = splitPath(publicPath)
  if (pathname === '/' || pathname === '') return `${route.path}${search}${hash}`
  if (pathname === '/index.md') return `${route.path}.md${search}${hash}`
  if (pathname === route.path || pathname.startsWith(`${route.path}/`) || pathname === `${route.path}.md`) {
    return `${pathname}${search}${hash}`
  }
  return `${route.path}${pathname.startsWith('/') ? pathname : `/${pathname}`}${search}${hash}`
}

export function isSharedSubdomainPath(pathname: string): boolean {
  if (pathname === '/.well-known' || pathname.startsWith('/.well-known/')) return true
  if (SHARED_EXACT.has(pathname)) return true
  const last = pathname.split('/').pop() ?? ''
  if (!last.includes('.')) return false
  if (last.endsWith('.md') || last.endsWith('.xml') || last.endsWith('.atom')) return false
  return true
}

export function canonicalUrlForHost(internalPath: string, routingHost: string): string {
  if (hostnameIsOnion(routingHost) || routingHost === onionHost()) {
    const raw = internalPath.startsWith('/') ? internalPath : `/${internalPath}`
    const { pathname, search, hash } = splitPath(raw)
    return onionUrl(pathname, `${search}${hash}`)
  }
  return canonicalUrl(internalPath)
}

export function canonicalUrl(internalPath: string): string {
  const raw = internalPath.startsWith('/') ? internalPath : `/${internalPath}`
  const { pathname, search, hash } = splitPath(raw)
  if (isSharedSubdomainPath(pathname)) {
    const path = pathname === '/' ? '' : pathname
    return `https://${PRIMARY_HOST}${path}${search}${hash}`
  }
  const route = subdomainRouteForPath(pathname)
  if (!route) {
    const path = pathname === '/' ? '' : pathname
    return `https://${PRIMARY_HOST}${path}${search}${hash}`
  }
  const pub = publicPathFor(`${pathname}${search}${hash}`, route)
  return `https://${route.host}${pub === '/' ? '/' : pub}`
}

type HrefContext = {
  requestHost: string
  routingHost: string
  previewName: string | null
}

function withPreviewParam(pathAndQuery: string, routeName: string | null): string {
  const { pathname, search, hash } = splitPath(pathAndQuery)
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  if (routeName) params.set(PREVIEW_SUBDOMAIN_PARAM, routeName)
  else params.delete(PREVIEW_SUBDOMAIN_PARAM)
  const query = params.toString()
  return `${pathname || '/'}${query ? `?${query}` : ''}${hash}`
}

export function siteHref(internalPath: string, ctx: HrefContext): string {
  // A caller may already hold a mapped URL. Prefixing "/" would turn
  // https://paper.leprechaunswap.io/ into the relative path /https://paper...
  if (internalPath.startsWith('https://') || internalPath.startsWith('http://')) return internalPath
  const raw = internalPath.startsWith('/') ? internalPath : `/${internalPath}`
  const { pathname, search, hash } = splitPath(raw)
  const target = subdomainRouteForPath(pathname)
  const current = subdomainRouteByHost(ctx.routingHost)

  if (!isProductionSiteHost(ctx.routingHost) && !ctx.previewName) {
    return `${pathname}${search}${hash}`
  }

  if (ctx.previewName) {
    if (target) return withPreviewParam(publicPathFor(`${pathname}${search}${hash}`, target), target.name)
    return withPreviewParam(`${pathname}${search}${hash}`, null)
  }

  if (!isProductionSiteHost(ctx.requestHost)) return `${pathname}${search}${hash}`

  if (target) {
    const pub = publicPathFor(`${pathname}${search}${hash}`, target)
    if (current?.host === target.host) return pub
    return `https://${target.host}${pub === '/' ? '/' : pub}`
  }

  if (current) return `https://${PRIMARY_HOST}${pathname === '/' ? '/' : pathname}${search}${hash}`
  return `${pathname}${search}${hash}`
}

export function publicAbsoluteUrl(internalPath: string, origin: string): string {
  let url: URL
  try {
    url = new URL(origin)
  } catch {
    return canonicalUrl(internalPath)
  }
  const host = url.hostname.replace(/\.$/, '').toLowerCase()
  const href = siteHref(internalPath, { requestHost: host, routingHost: host, previewName: null })
  if (href.startsWith('https://') || href.startsWith('http://')) return href
  return `${url.origin}${href}`
}

export function onionPathFor(pathname: string, routingHost: string): string {
  const route = subdomainRouteByHost(routingHost)
  if (!route || isSharedSubdomainPath(pathname)) return pathname
  return splitPath(internalPathFor(pathname, route)).pathname
}

function looksLikePrimaryPath(pathname: string): boolean {
  if (pathname === '/') return false
  const path = barePath(pathname)
  if (/^\/sell-.+-buy-.+$/.test(path)) return true
  return PRIMARY_PREFIXES.some(prefix => path === prefix || path.startsWith(`${prefix}/`))
}

function destinationFor(route: SubdomainRoute | null, mappedPath: string, search: string, previewName: string | null, currentHost: string): string {
  const path = mappedPath || '/'
  if (previewName) return withPreviewParam(`${path}${search}`, route?.name ?? null)
  const host = route ? route.host : PRIMARY_HOST
  if (currentHost === host) return `${path}${search}`
  return `https://${host}${path}${search}`
}

const RETIRED_SOCIAL_HOST = 'social.leprechaunswap.io'

export function retiredSocialTarget(input: {
  requestHost: string
  routingHost: string
  previewName: string | null
  pathname: string
}): string | null {
  const path = barePath(input.pathname)
  const socialPath = path === '/social' || path.startsWith('/social/')
  const socialHost =
    input.routingHost === RETIRED_SOCIAL_HOST ||
    input.requestHost === RETIRED_SOCIAL_HOST ||
    input.previewName === 'social'
  if (!socialPath && !socialHost) return null

  if (hostnameIsOnion(input.requestHost) || hostnameIsOnion(input.routingHost)) {
    return onionUrl('/')
  }
  if (input.previewName || (!isProductionSiteHost(input.routingHost) && input.routingHost !== RETIRED_SOCIAL_HOST)) {
    return '/'
  }
  return `https://${PRIMARY_HOST}/`
}

const RETIRED_BAZAAR_HOST = 'market.leprechaunswap.io'

export function retiredBazaarTarget(input: {
  requestHost: string
  routingHost: string
  previewName: string | null
  pathname: string
}): string | null {
  const path = barePath(input.pathname)
  const bazaarPath = path === '/bazaar' || path.startsWith('/bazaar/')
  const bazaarHost =
    input.routingHost === RETIRED_BAZAAR_HOST ||
    input.requestHost === RETIRED_BAZAAR_HOST ||
    input.previewName === 'market'
  if (!bazaarPath && !bazaarHost) return null

  if (hostnameIsOnion(input.requestHost) || hostnameIsOnion(input.routingHost)) {
    return onionUrl('/')
  }
  if (input.previewName || (!isProductionSiteHost(input.routingHost) && input.routingHost !== RETIRED_BAZAAR_HOST)) {
    return '/'
  }
  return `https://${PRIMARY_HOST}/`
}

export function redirectTargetFor(input: {
  requestHost: string
  routingHost: string
  previewName: string | null
  pathname: string
  search: string
}): string | null {
  const { requestHost, routingHost, previewName, pathname, search } = input
  if (!isProductionSiteHost(routingHost) && !previewName) return null
  if (isSharedSubdomainPath(pathname) && pathname !== '/developers.md' && !pathname.startsWith('/developers/')) {
    // Shared files stay put, except developer markdown twins which belong on the developers host.
    if (!(pathname === '/developers.md' || (pathname.startsWith('/developers/') && pathname.endsWith('.md')))) return null
  }

  const owner = subdomainRouteForPath(pathname)
  const current = subdomainRouteByHost(routingHost)

  if (requestHost === APEX_HOST) {
    if (owner) {
      const mapped = publicPathFor(pathname, owner)
      return destinationFor(owner, mapped === '/' ? '/' : mapped, search, previewName, requestHost)
    }
    return `https://${PRIMARY_HOST}${pathname}${search}`
  }

  // Old path-based URLs on www (or a preview standing in for www) move to the section host.
  if (owner && routingHost !== owner.host && (routingHost === PRIMARY_HOST || Boolean(previewName && !current))) {
    const mapped = publicPathFor(pathname, owner)
    return destinationFor(owner, mapped === '/' ? '/' : mapped, search, previewName, routingHost)
  }

  if (!current) return null

  // Unstripped section paths on the section host canonicalize to the short URL.
  if (pathname === current.path || pathname.startsWith(`${current.path}/`) || pathname === `${current.path}.md`) {
    const mapped = publicPathFor(pathname, current)
    return destinationFor(current, mapped === '/' ? '/' : mapped, search, previewName, previewName ? '' : current.host)
  }

  if (isSharedSubdomainPath(pathname) || pathname === '/' || pathname === '/index.md') return null

  if (owner && owner.host !== current.host) {
    const mapped = publicPathFor(pathname, owner)
    return destinationFor(owner, mapped === '/' ? '/' : mapped, search, previewName, routingHost)
  }

  if (!owner && looksLikePrimaryPath(pathname)) {
    return destinationFor(null, pathname, search, previewName, routingHost)
  }

  return null
}

export function rewritePathFor(routingHost: string, pathname: string): string | null {
  const route = subdomainRouteByHost(routingHost)
  if (!route) return null
  if (isSharedSubdomainPath(pathname) && pathname !== '/index.md') return null
  if (pathname === route.path || pathname.startsWith(`${route.path}/`) || pathname === `${route.path}.md`) return null
  return splitPath(internalPathFor(pathname, route)).pathname
}

// Name-based guesses such as /docs and /quickstart. These used to live in
// next.config, which redirected /quickstart to /developers/quickstart before
// the proxy could map that path back to /quickstart on the developers host.
export const DEVELOPER_PATH_ALIASES: Record<string, string> = {
  '/docs': '/developers',
  '/api-docs': '/developers/api',
  '/documentation': '/developers',
  '/developer': '/developers',
  '/sdk': '/developers/sdks',
  '/sdks': '/developers/sdks',
  '/quickstart': '/developers/quickstart'
}

export function developerAliasTarget(input: {
  requestHost: string
  routingHost: string
  previewName: string | null
  pathname: string
  search: string
}): string | null {
  const internal = DEVELOPER_PATH_ALIASES[input.pathname]
  if (!internal) return null
  const route = subdomainRouteForPath(internal)
  if (!route) return null

  const previewDevelopers = input.previewName === route.name
  const onDevelopersHost = input.routingHost === route.host
  if (previewDevelopers || onDevelopersHost) {
    const mapped = publicPathFor(internal, route)
    const destPath = mapped === '/' ? '/' : mapped
    if (input.pathname === destPath) return null
    return destinationFor(route, destPath, input.search, input.previewName, previewDevelopers ? '' : route.host)
  }

  if (!isProductionSiteHost(input.routingHost) && !input.previewName) {
    return `${internal}${input.search}`
  }

  const mapped = publicPathFor(internal, route)
  return destinationFor(route, mapped === '/' ? '/' : mapped, input.search, input.previewName, input.routingHost)
}
