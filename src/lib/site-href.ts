import { headers } from 'next/headers'
import { visitorHostname } from '@/lib/onion'
import { effectiveRoutingHost, siteHref } from '@/lib/site-hosts'

export async function requestSiteHref(path: string): Promise<string> {
  const headerList = await headers()
  const routing = effectiveRoutingHost({
    hostHeader: headerList.get('host'),
    forwardedHostHeader: headerList.get('x-forwarded-host')
  })
  const previewName = headerList.get('x-preview-subdomain') || routing.previewName
  const routingHost = headerList.get('x-routing-host') || routing.routingHost
  return siteHref(path, {
    requestHost: visitorHostname(headerList.get('host'), headerList.get('x-forwarded-host')) || routing.requestHost,
    routingHost,
    previewName
  })
}

export async function requestSiteHrefs<T extends Record<string, string>>(paths: T): Promise<{ [K in keyof T]: string }> {
  const entries = await Promise.all(Object.entries(paths).map(async ([key, path]) => [key, await requestSiteHref(path)] as const))
  return Object.fromEntries(entries) as { [K in keyof T]: string }
}
