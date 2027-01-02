import { subdomainRouteByHost, subdomainRouteByName, subdomainRouteForPath } from '@/lib/site-hosts'

// Cartoon donkey logos for each menu section. Files live in public/menu-logos
// and carry a -v1 suffix so a redraw can ship under a new name and bust caches.
export type SectionLogoKey =
  | 'swap'
  | 'pay'
  | 'getPaid'
  | 'track'
  | 'status'
  | 'guides'
  | 'pools'
  | 'paperWallet'
  | 'privacyTools'
  | 'signals'
  | 'timeMachine'
  | 'rescue'
  | 'verify'
  | 'developers'
  | 'embed'
  | 'monero'
  | 'noJs'
  | 'pairs'
  | 'faq'
  | 'privacyProof'

export type SectionLogo = {
  key: SectionLogoKey
  /** 256px webp, used by the menu cards and as the header fallback. */
  src: string
  /** 512px webp, used by the header on high-density screens. */
  src512: string
  alt: string
}

const ALT: Record<SectionLogoKey, string> = {
  swap: 'ass-swap logo: donkey smoking a joint holding a swap sign',
  pay: 'ass-pay logo: donkey smoking a joint holding a payment terminal',
  getPaid: 'ass-paid logo: donkey smoking a joint holding a handful of coins',
  track: 'ass-track logo: donkey smoking a joint with binoculars',
  status: 'ass-status logo: donkey smoking a joint with a status clipboard',
  guides: 'ass-guides logo: donkey smoking a joint reading a book',
  pools: 'ass-pools logo: donkey smoking a joint with gold coins and a pool',
  paperWallet: 'ass-paper logo: donkey smoking a joint holding a paper wallet',
  privacyTools: 'ass-tools logo: donkey smoking a joint in a superhero cape with tools',
  signals: 'ass-signals logo: donkey smoking a joint with a signal chart',
  timeMachine: 'ass-time logo: donkey smoking a joint with a time machine wheel',
  rescue: 'ass-rescue logo: donkey smoking a joint in a lifeguard outfit with a lifebuoy',
  verify: 'ass-verify logo: donkey smoking a joint holding a verified shield',
  developers: 'ass-dev logo: donkey smoking a joint coding on a laptop',
  embed: 'ass-embed logo: donkey smoking a joint with a browser window',
  monero: 'ass-monero logo: donkey smoking a joint holding a Monero coin',
  noJs: 'ass-nojs logo: donkey smoking a joint with a crossed-out JS sign',
  pairs: 'ass-pairs logo: donkey smoking a joint juggling coin pairs',
  faq: 'ass-faq logo: donkey smoking a joint with a question mark',
  privacyProof: 'ass-proof logo: donkey smoking a joint in a mask holding a privacy sign'
}

export function sectionLogo(key: SectionLogoKey): SectionLogo {
  const version = key === 'getPaid' ? 'v2' : 'v1'
  return {
    key,
    src: `/menu-logos/${key}-${version}.webp`,
    src512: `/menu-logos/${key}-${version}-512.webp`,
    alt: ALT[key]
  }
}

// Internal path prefixes for each section. Longest prefix wins. The swap
// section is the home page, which keeps the main ass-swap logo, so it is not
// listed. /wallet, /node and the explorer belong to their own logos.
const PATH_LOGOS: ReadonlyArray<readonly [string, SectionLogoKey]> = (
  [
    ['/pay', 'pay'],
    ['/get-paid', 'getPaid'],
    ['/track', 'track'],
    ['/status', 'status'],
    ['/guides', 'guides'],
    ['/pools', 'pools'],
    ['/paper-wallet', 'paperWallet'],
    ['/tools', 'privacyTools'],
    ['/signals', 'signals'],
    ['/time-machine', 'timeMachine'],
    ['/rescue', 'rescue'],
    ['/verify', 'verify'],
    ['/developers', 'developers'],
    ['/embed', 'embed'],
    ['/monero', 'monero'],
    ['/nojs', 'noJs'],
    ['/swap', 'pairs'],
    ['/faq', 'faq'],
    ['/privacy-proof', 'privacyProof']
  ] as ReadonlyArray<readonly [string, SectionLogoKey]>
).slice().sort((a, b) => b[0].length - a[0].length)

function logoForInternalPath(path: string): SectionLogo | null {
  const clean = (path.split(/[?#]/)[0] || '/').replace(/\/+$/, '') || '/'
  const match = PATH_LOGOS.find(([prefix]) => clean === prefix || clean.startsWith(`${prefix}/`))
  return match ? sectionLogo(match[1]) : null
}

/**
 * Logo for the top-left header brand on the current page, or null to keep the
 * main ass-swap logo. Mirrors currentSiteSection: on a section subdomain (or a
 * preview standing in for one) the browser path is the short public path, so
 * the host decides the section unless the path names another section.
 */
export function headerSectionLogo(input: { pathname: string | null; routingHost: string; previewName: string | null }): SectionLogo | null {
  const pathname = input.pathname || '/'

  if (input.previewName) {
    const preview = subdomainRouteByName(input.previewName)
    if (preview) return logoForHostRoute(pathname, preview.path)
  }

  const hostRoute = subdomainRouteByHost(input.routingHost)
  if (hostRoute) return logoForHostRoute(pathname, hostRoute.path)

  return logoForInternalPath(pathname)
}

function logoForHostRoute(pathname: string, routePath: string): SectionLogo | null {
  if (pathname === '/' || pathname === '') return logoForInternalPath(routePath)
  if (pathname === routePath || pathname.startsWith(`${routePath}/`)) return logoForInternalPath(routePath)
  const nested = subdomainRouteForPath(pathname)
  if (nested) return logoForInternalPath(nested.path)
  const own = logoForInternalPath(pathname)
  if (own) return own
  return logoForInternalPath(routePath)
}
