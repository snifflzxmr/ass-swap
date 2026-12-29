import { subdomainRouteByHost, subdomainRouteByName, subdomainRouteForPath } from '@/lib/site-hosts'

export type SiteNavSection = {
  id: string
  path: string
  labelNs: 'header' | 'menu' | 'footer'
  labelKey: string
}

// Every public section the mobile drawer must list. Paths are internal;
// siteHref turns them into subdomain URLs on clearnet and path URLs on onion,
// preview, and localhost.
export const SITE_NAV_SECTIONS: readonly SiteNavSection[] = [
  { id: 'swap', path: '/', labelNs: 'header', labelKey: 'swap' },
  { id: 'market', path: '/bazaar', labelNs: 'header', labelKey: 'market' },
  { id: 'social', path: '/social', labelNs: 'header', labelKey: 'social' },
  { id: 'pay', path: '/pay', labelNs: 'menu', labelKey: 'pay' },
  { id: 'track', path: '/track', labelNs: 'menu', labelKey: 'track' },
  { id: 'node', path: '/node', labelNs: 'menu', labelKey: 'node' },
  { id: 'status', path: '/status', labelNs: 'menu', labelKey: 'status' },
  { id: 'guides', path: '/guides', labelNs: 'menu', labelKey: 'guides' },
  { id: 'pools', path: '/pools', labelNs: 'menu', labelKey: 'pools' },
  { id: 'paper', path: '/paper-wallet', labelNs: 'menu', labelKey: 'paperWallet' },
  { id: 'signals', path: '/signals', labelNs: 'menu', labelKey: 'signals' },
  { id: 'time-machine', path: '/time-machine', labelNs: 'menu', labelKey: 'timeMachine' },
  { id: 'rescue', path: '/rescue', labelNs: 'menu', labelKey: 'rescue' },
  { id: 'verify', path: '/verify', labelNs: 'menu', labelKey: 'verify' },
  { id: 'developers', path: '/developers', labelNs: 'footer', labelKey: 'developers' }
]

export const PRIMARY_NAV_IDS = ['swap', 'market', 'social', 'track'] as const

export const REQUIRED_MOBILE_MENU_IDS = SITE_NAV_SECTIONS.map(section => section.id)

function sectionIdForPath(path: string): string {
  if (path === '/') return 'swap'
  const match = SITE_NAV_SECTIONS.find(section => section.path !== '/' && (path === section.path || path.startsWith(`${section.path}/`)))
  return match?.id ?? ''
}

export function currentSiteSection(input: { pathname: string | null; routingHost: string; previewName: string | null }): string {
  if (input.previewName) {
    const preview = subdomainRouteByName(input.previewName)
    if (preview) return sectionIdForPath(preview.path)
  }

  const hostRoute = subdomainRouteByHost(input.routingHost)
  const pathname = input.pathname || '/'

  if (hostRoute) {
    // Browser path on a section host is the public short path (`/`, `/login`).
    if (pathname === '/' || pathname === '') return sectionIdForPath(hostRoute.path)
    if (pathname === hostRoute.path || pathname.startsWith(`${hostRoute.path}/`)) return sectionIdForPath(hostRoute.path)
    const nested = subdomainRouteForPath(pathname)
    if (nested) return sectionIdForPath(nested.path)
    return sectionIdForPath(hostRoute.path)
  }

  return sectionIdForPath(pathname)
}

export function primaryNavSections(): SiteNavSection[] {
  return PRIMARY_NAV_IDS.map(id => SITE_NAV_SECTIONS.find(section => section.id === id)!).filter(Boolean)
}
