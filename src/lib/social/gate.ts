import { redirect } from 'next/navigation'
import { currentUser, type SocialUser } from './auth'
import { socialHref, withQuery } from './href'

const PUBLIC_PREFIXES = ['/social/register', '/social/login', '/social/rules']

export function isPublicSocialPath(pathname: string): boolean {
  const path = pathname.split('?')[0] ?? pathname
  if (path === '/social' || path === '/social/') return true
  return PUBLIC_PREFIXES.some(prefix => path === prefix || path.startsWith(`${prefix}/`))
}

export function safeSocialReturnPath(value: string | null | undefined): string {
  const raw = String(value ?? '').trim()
  if (!raw.startsWith('/social')) return '/social'
  if (raw.startsWith('//') || raw.includes('\\') || raw.includes('..')) return '/social'
  const path = raw.split('?')[0] ?? raw
  if (path.includes('://') || path.includes('//')) return '/social'
  return raw
}

export async function requireSocialUser(returnPath: string): Promise<SocialUser> {
  const user = await currentUser()
  if (user) return user
  const login = await socialHref('/social/login')
  redirect(withQuery(login, { next: safeSocialReturnPath(returnPath) }))
}

export function gatedSocialMetadata() {
  return { robots: { index: false, follow: false } }
}
