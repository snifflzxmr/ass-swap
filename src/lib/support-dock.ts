import { hostnameIsOnion } from '@/lib/onion'
import { subdomainRouteByHost, subdomainRouteByName } from '@/lib/site-hosts'

export type SupportDockHost = {
  requestHost: string
  routingHost: string
  previewName: string | null
}

// The swap card fills the viewport on a phone, so the floating pill stays off
// those routes. Section hosts use / as their own index, not the swap card.
// Host comes from the server-rendered SiteHost context so the first client
// render matches the HTML. Do not read window during render.
export function hidesSupportDock(path: string, host: SupportDockHost): boolean {
  if (path === '/widget' || path.startsWith('/widget/')) return true
  if (path === '/social' || path.startsWith('/social/')) return true
  if (host.routingHost === 'social.leprechaunswap.io' || host.requestHost === 'social.leprechaunswap.io' || host.previewName === 'social') {
    return true
  }

  const sectionHost = Boolean(subdomainRouteByHost(host.routingHost) || (host.previewName && subdomainRouteByName(host.previewName)))
  const onion = hostnameIsOnion(host.requestHost) || hostnameIsOnion(host.routingHost)
  if (path === '/' && sectionHost && !onion) return false
  if (path === '/') return true

  const [segment] = path.split('/').filter(Boolean)
  return segment !== undefined && /^sell-.+-buy-.+$/.test(segment) && path.split('/').filter(Boolean).length === 1
}
