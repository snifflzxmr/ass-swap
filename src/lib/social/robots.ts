import { rewritePathFor } from '@/lib/site-hosts'

export const SOCIAL_NOINDEX = 'noindex, nofollow'

function barePath(pathname: string): string {
  const path = (pathname.split('?')[0] ?? pathname).split('#')[0] ?? pathname
  return path.endsWith('.md') ? path.slice(0, -3) : path
}

export function socialDocumentPath(pathname: string, routingHost: string): string | null {
  const rewritten = rewritePathFor(routingHost, pathname)
  const path = barePath(rewritten || pathname)
  if (path === '/social' || path.startsWith('/social/')) return path
  return null
}

export function isSocialLandingPath(pathname: string, routingHost: string): boolean {
  const path = socialDocumentPath(pathname, routingHost)
  return path === '/social'
}

export function socialRobotsTag(pathname: string, routingHost: string): string | null {
  const path = socialDocumentPath(pathname, routingHost)
  if (!path || path === '/social') return null
  return SOCIAL_NOINDEX
}
