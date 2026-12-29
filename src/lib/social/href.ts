import { headers } from 'next/headers'
import { visitorHostname } from '@/lib/onion'
import { PREVIEW_SUBDOMAIN_PARAM, effectiveRoutingHost, siteHref } from '@/lib/site-hosts'

export async function socialHref(internalPath: string): Promise<string> {
  const headerList = await headers()
  const routing = effectiveRoutingHost({
    hostHeader: headerList.get('host'),
    forwardedHostHeader: headerList.get('x-forwarded-host'),
    onionHeader: headerList.get('x-leprechaun-onion')
  })
  const previewName = headerList.get('x-preview-subdomain') || routing.previewName
  const routingHost = headerList.get('x-routing-host') || routing.routingHost
  return siteHref(internalPath, {
    requestHost:
      visitorHostname(headerList.get('host'), headerList.get('x-forwarded-host'), headerList.get('x-leprechaun-onion')) ||
      routing.requestHost,
    routingHost,
    previewName
  })
}

export function previewField(previewName: string | null): { name: string; value: string } | null {
  return previewName ? { name: PREVIEW_SUBDOMAIN_PARAM, value: previewName } : null
}

export function redirectPath(internalPath: string, request: Request, previewName?: string | null): string {
  const url = new URL(request.url)
  const host =
    visitorHostname(request.headers.get('host'), request.headers.get('x-forwarded-host'), request.headers.get('x-leprechaun-onion')) ||
    url.hostname
  const routing = effectiveRoutingHost({
    hostHeader: request.headers.get('host'),
    forwardedHostHeader: request.headers.get('x-forwarded-host'),
    onionHeader: request.headers.get('x-leprechaun-onion'),
    fallbackHostname: url.hostname,
    searchParams: url.searchParams
  })
  const preview = previewName || routing.previewName
  return siteHref(internalPath, {
    requestHost: host,
    routingHost: preview ? routing.routingHost : host,
    previewName: preview
  })
}

export function withQuery(path: string, query: Record<string, string | undefined>): string {
  const url = new URL(path, 'https://social.leprechaunswap.io')
  for (const [key, value] of Object.entries(query)) {
    if (value) url.searchParams.set(key, value)
  }
  return `${url.pathname}${url.search}`
}
