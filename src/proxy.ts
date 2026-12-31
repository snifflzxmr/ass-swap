import { NextRequest, NextResponse } from 'next/server'
import { AppConfig, PRIMARY_HOST } from '@/config'
import { CDN, NO_STORE_HEADERS, publicCdnHeaders } from '@/lib/cdn-cache'
import { hostnameIsOnion, onionUrl, requestHostname, visitorHostname } from '@/lib/onion'
import { contentSecurityPolicy, corpForPath, documentSecurityHeaders } from '@/lib/security-headers'
import { agentModeJson, agentModeMarkdown } from '@/lib/agent/agent-mode'
import { discoveryFiles } from '@/lib/agent/discovery-files'
import { markdownForPage, markdownForSuffixPath } from '@/lib/agent/markdown-pages'
import { MCP_ENDPOINT_ALIASES } from '@/lib/agent/mcp-tools'
import { coreMcpServerCardResponse, redirectToCoreMcp } from '@/lib/agent/core-mcp'
import { apexCanonicalUrl, isApexHost, isNip05Path, NIP05_HEADERS, nip05Document } from '@/lib/nostr-nip05'
import { PREVIEW_SUBDOMAIN_PARAM, developerAliasTarget, effectiveRoutingHost, onionPathFor, redirectTargetFor, retiredBazaarTarget, retiredSocialTarget, rewritePathFor } from '@/lib/site-hosts'

function prefersMarkdown(req: NextRequest) {
  const accept = req.headers.get('accept')?.toLowerCase()
  if (!accept || !accept.includes('text/markdown')) return false

  let markdownQ = 0
  let htmlQ = 0
  for (const entry of accept.split(',')) {
    const [type, ...params] = entry.split(';').map(part => part.trim())
    let q = 1
    for (const param of params) {
      if (param.startsWith('q=')) q = Number(param.slice(2)) || 0
    }
    if (type === 'text/markdown') markdownQ = Math.max(markdownQ, q)
    if (type === 'text/html') htmlQ = Math.max(htmlQ, q)
  }
  return markdownQ > 0 && markdownQ >= htmlQ
}

function allowsFraming(pathname: string) {
  return pathname === '/widget' || pathname.startsWith('/widget/') || pathname === '/embed' || pathname.startsWith('/embed/')
}

function requestNonce() {
  return Buffer.from(crypto.randomUUID()).toString('base64')
}

// next.config headers are not applied to a response this proxy returns itself.
function withSecurityHeaders(response: NextResponse, pathname: string, nonce: string, onionPath = pathname) {
  for (const header of documentSecurityHeaders(allowsFraming(pathname), nonce, pathname)) response.headers.set(header.key, header.value)
  response.headers.set('Onion-Location', onionUrl(onionPath))
  return response
}

function isPrefetch(req: NextRequest) {
  if (req.headers.has('next-router-prefetch')) return true
  const purpose = `${req.headers.get('purpose') || ''} ${req.headers.get('sec-purpose') || ''}`
  return purpose.includes('prefetch')
}

function applyCorp(response: NextResponse, pathname: string) {
  const corp = corpForPath(pathname, allowsFraming(pathname))
  if (corp) response.headers.set('Cross-Origin-Resource-Policy', corp)
  return response
}

// Next reads the CSP on the request and stamps that nonce onto its own scripts.
// Prefetches are left alone: a nonce baked into a prefetch would not match the
// document that is actually shown.
function nextWithNonce(req: NextRequest, rewritePath?: string | null, onionPath?: string, routingHost?: string, previewName?: string | null) {
  if (isPrefetch(req) && !rewritePath) return NextResponse.next()
  const nonce = requestNonce()
  const pathname = rewritePath || req.nextUrl.pathname
  const csp = contentSecurityPolicy(allowsFraming(pathname), nonce, pathname === '/tools' || pathname.startsWith('/tools/'))
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('x-pathname', pathname)
  if (routingHost) requestHeaders.set('x-routing-host', routingHost)
  if (previewName) requestHeaders.set('x-preview-subdomain', previewName)
  requestHeaders.set('Content-Security-Policy', csp)
  const init = { request: { headers: requestHeaders } }
  let response: NextResponse
  if (rewritePath) {
    const url = req.nextUrl.clone()
    url.pathname = rewritePath
    url.searchParams.delete(PREVIEW_SUBDOMAIN_PARAM)
    response = NextResponse.rewrite(url, init)
  } else {
    response = NextResponse.next(init)
  }
  response.headers.set('Content-Security-Policy', csp)
  response.headers.set('Onion-Location', onionUrl(onionPath ?? pathname))
  if (pathname === '/tools' || pathname.startsWith('/tools/')) {
    for (const header of documentSecurityHeaders(false, nonce, pathname)) response.headers.set(header.key, header.value)
  }
  return applyCorp(response, pathname)
}

function nip05Response(req: NextRequest, nonce: string) {
  const pathname = req.nextUrl.pathname
  const method = req.method
  const headers = { ...NIP05_HEADERS }
  let response: NextResponse
  if (method === 'OPTIONS') {
    response = new NextResponse(null, { status: 204, headers })
  } else {
    const body = JSON.stringify(nip05Document(req.nextUrl.searchParams.get('name'), req.nextUrl.searchParams.has('name')))
    response = new NextResponse(method === 'HEAD' ? null : body, { status: 200, headers })
  }
  withSecurityHeaders(response, pathname, nonce)
  // documentSecurityHeaders sets CORP to same-origin. NIP-05 web clients need
  // cross-origin, and the cache/CORS values above must win on this route only.
  for (const [key, value] of Object.entries(NIP05_HEADERS)) response.headers.set(key, value)
  return response
}

function redirectPreserving(req: NextRequest, location: string, nonce: string, onionPath: string) {
  const url = location.startsWith('http') ? location : new URL(location, req.nextUrl.origin).toString()
  const response = NextResponse.redirect(url, 308)
  return withSecurityHeaders(response, req.nextUrl.pathname, nonce, onionPath)
}

export async function proxy(req: NextRequest) {
  const nonce = requestNonce()
  const pathname = req.nextUrl.pathname

  // NIP-05 fetchers refuse redirects, so this path is answered on every host,
  // including apex leprechaunswap.io.
  if (isNip05Path(pathname) && (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS')) {
    return nip05Response(req, nonce)
  }

  const visitorHost = visitorHostname(req.headers.get('host'), req.headers.get('x-forwarded-host'), req.headers.get('x-leprechaun-onion'))
  const routing = effectiveRoutingHost({
    hostHeader: req.headers.get('host'),
    forwardedHostHeader: req.headers.get('x-forwarded-host'),
    onionHeader: req.headers.get('x-leprechaun-onion'),
    fallbackHostname: req.nextUrl.hostname,
    searchParams: req.nextUrl.searchParams,
    cookieHeader: req.headers.get('cookie')
  })
  const onionPath = onionPathFor(pathname, routing.routingHost)

  const alias = developerAliasTarget({
    requestHost: routing.requestHost,
    routingHost: routing.routingHost,
    previewName: routing.previewName,
    pathname,
    search: req.nextUrl.search
  })
  if (alias) {
    return redirectPreserving(req, alias, nonce, onionPath)
  }

  const retiredSocial = retiredSocialTarget({
    requestHost: routing.requestHost,
    routingHost: routing.routingHost,
    previewName: routing.previewName,
    pathname
  })
  if (retiredSocial) {
    return redirectPreserving(req, retiredSocial, nonce, onionPath)
  }

  const retiredBazaar = retiredBazaarTarget({
    requestHost: routing.requestHost,
    routingHost: routing.routingHost,
    previewName: routing.previewName,
    pathname
  })
  if (retiredBazaar) {
    return redirectPreserving(req, retiredBazaar, nonce, onionPath)
  }

  const redirected = redirectTargetFor({
    requestHost: routing.requestHost,
    routingHost: routing.routingHost,
    previewName: routing.previewName,
    pathname,
    search: req.nextUrl.search
  })
  if (redirected) {
    return redirectPreserving(req, redirected, nonce, onionPath)
  }

  // Once Vercel serves the apex host directly, keep canonical URLs on www.
  // /.well-known/nostr.json is excluded above so NIP-05 stays on a 200.
  // Section paths on the apex already redirected to their subdomain above.
  if (!hostnameIsOnion(visitorHost) && isApexHost(req.headers.get('host'), req.nextUrl.hostname)) {
    return NextResponse.redirect(apexCanonicalUrl(pathname, req.nextUrl.search), 308)
  }

  if (MCP_ENDPOINT_ALIASES.has(pathname)) {
    if (req.method === 'GET' || req.method === 'HEAD') return coreMcpServerCardResponse(req.method)
    return redirectToCoreMcp()
  }

  const rewritePath = rewritePathFor(routing.routingHost, pathname)
  const internalPath = rewritePath || pathname

  // Registered discovery files are served ahead of the filesystem routes.
  if (req.method === 'GET' || req.method === 'HEAD') {
    const file = discoveryFiles[internalPath] ?? discoveryFiles[pathname]
    if (file) {
      // Generated once per build and identical for every caller, so a short
      // shared-cache window costs nothing but a minute of staleness after a
      // deploy, and keeps agent fetches off the origin.
      const headers: Record<string, string> = { 'Content-Type': file.contentType, ...publicCdnHeaders(CDN.discovery) }
      if (pathname === '/.well-known/api-catalog' || internalPath === '/.well-known/api-catalog') {
        headers.Link = `<${AppConfig.baseUrl}/.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"`
      }
      return withSecurityHeaders(new NextResponse(req.method === 'HEAD' ? null : file.body, { headers }), pathname, nonce, onionPath)
    }

    // Markdown twin for any content page: appending .md to a page URL returns
    // that page as markdown. Registered files above win, so /developers.md and
    // /index.md keep their canonical bodies.
    const twin = await markdownForSuffixPath(internalPath)
    if (twin) {
      return withSecurityHeaders(
        new NextResponse(req.method === 'HEAD' ? null : twin, {
          headers: { 'Content-Type': 'text/markdown; charset=utf-8' }
        }),
        pathname,
        nonce,
        onionPath
      )
    }
  }

  const host = visitorHost || requestHostname(req.headers.get('host')) || (req.headers.get('host') || '').split(':')[0]
  // Preview, localhost, onion, and unknown hosts skip production-only extras
  // below. They still need the per-request nonce, or Next renders without one.
  const productionPrimary = routing.routingHost === PRIMARY_HOST && !routing.previewName
  if (!productionPrimary && !host.endsWith('.thorchain.org')) {
    const negotiated = prefersMarkdown(req) ? await markdownForPage(internalPath) : null
    if (negotiated) {
      return withSecurityHeaders(
        new NextResponse(negotiated, {
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            Vary: 'Accept',
            ...NO_STORE_HEADERS,
            'x-markdown-tokens': String(Math.ceil(negotiated.split(/\s+/).length * 1.35))
          }
        }),
        pathname,
        nonce,
        onionPath
      )
    }
    return nextWithNonce(req, rewritePath, onionPath, routing.routingHost, routing.previewName)
  }

  const { search } = req.nextUrl

  // ?mode=agent serves the structured agent view of the homepage instead of
  // the client-rendered swap UI: capabilities, endpoints, auth, and pricing.
  if (productionPrimary && pathname === '/' && req.nextUrl.searchParams.get('mode') === 'agent') {
    const wantsJson = (req.headers.get('accept') || '').toLowerCase().includes('application/json')
    return withSecurityHeaders(
      new NextResponse(wantsJson ? agentModeJson : agentModeMarkdown, {
        headers: {
          'Content-Type': wantsJson ? 'application/json; charset=utf-8' : 'text/markdown; charset=utf-8',
          Vary: 'Accept',
          ...NO_STORE_HEADERS
        }
      }),
      pathname,
      nonce,
      onionPath
    )
  }

  const negotiated = productionPrimary && prefersMarkdown(req) ? await markdownForPage(pathname) : null
  if (negotiated) {
    // no-store: these URLs serve HTML to browsers, and CDNs don't reliably
    // key their cache on Accept, so the markdown variant must never land
    // in a shared cache.
    return withSecurityHeaders(
      new NextResponse(negotiated, {
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          Vary: 'Accept',
          ...NO_STORE_HEADERS,
          'x-markdown-tokens': String(Math.ceil(negotiated.split(/\s+/).length * 1.35))
        }
      }),
      pathname,
      nonce,
      onionPath
    )
  }

  void search
  return nextWithNonce(req, rewritePath, onionPath, routing.routingHost, routing.previewName)
}

export const config = {
  matcher: ['/((?!_next/|api/).*)']
}
