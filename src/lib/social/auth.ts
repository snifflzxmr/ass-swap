import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { newId, nowIso, sqlGet, sqlRun } from './db'
import { asFlag } from '@/lib/bazaar/flags'
import { normalizeFingerprint } from '@/lib/bazaar/pgp'

export type SocialUser = {
  id: string
  username: string
  pgp_public_key: string
  pgp_fingerprint: string
  bio: string
  is_banned: number | boolean | string | null
  ban_reason: string | null
  created_at: string
  paid_verified?: number | boolean | string | null
  bazaar_shop_url?: string | null
  avatar_updated_at?: string | null
  banner_updated_at?: string | null
  creator_xmr_address?: string | null
  creator_enabled?: number | boolean | string | null
  creator_affirmed?: number | boolean | string | null
  subscription_usd?: string | null
  secret_usd?: string | null
  secret_term?: string | null
  secret_with_sub?: number | boolean | string | null
  secret_blurb?: string | null
  profile_adult?: number | boolean | string | null
  creator_admin_disabled?: number | boolean | string | null
  dm_inbox_usd?: string | null
  hide_18plus?: number | boolean | string | null
}

export const SOCIAL_USER_COLUMNS =
  'id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, ban_reason, created_at, paid_verified, bazaar_shop_url, avatar_updated_at, banner_updated_at, creator_xmr_address, creator_enabled, creator_affirmed, subscription_usd, secret_usd, secret_term, secret_with_sub, secret_blurb, profile_adult, creator_admin_disabled, dm_inbox_usd, hide_18plus'

const COOKIE = 'lb_social'
const MAX_AGE = 60 * 60 * 24 * 14

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  const expires = new Date(Date.now() + MAX_AGE * 1000).toISOString()
  await sqlRun('insert into social_sessions (id, user_id, token_hash, expires_at) values (?, ?, ?, ?)', [
    newId('ses'),
    userId,
    sha256(token),
    expires
  ])
  return token
}

export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`
}

export function clearSessionCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
}

export function readSessionToken(request: Request): string | undefined {
  const cookie = request.headers.get('cookie') ?? ''
  const match = cookie.match(/(?:^|;\s*)lb_social=([^;]+)/)
  const token = match?.[1]
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined
  return token
}

export async function readCookieToken(): Promise<string | undefined> {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined
  return token
}

export async function userFromToken(token: string | undefined): Promise<SocialUser | null> {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const row = await sqlGet<SocialUser>(
    `select u.id, u.username, u.pgp_public_key, u.pgp_fingerprint, u.bio, u.is_banned, u.ban_reason, u.created_at, u.paid_verified, u.bazaar_shop_url, u.avatar_updated_at, u.banner_updated_at, u.creator_xmr_address, u.creator_enabled, u.creator_affirmed, u.subscription_usd, u.secret_usd, u.secret_term, u.secret_with_sub, u.secret_blurb, u.profile_adult, u.creator_admin_disabled, u.dm_inbox_usd, u.hide_18plus
       from social_sessions s join social_users u on u.id = s.user_id
      where s.token_hash = ? and s.expires_at > ?`,
    [sha256(token), nowIso()]
  )
  return row ?? null
}

export async function userFromRequest(request: Request): Promise<SocialUser | null> {
  return userFromToken(readSessionToken(request))
}

export async function currentUser(): Promise<SocialUser | null> {
  return userFromToken(await readCookieToken())
}

export async function destroySession(token: string | undefined) {
  if (!token) return
  await sqlRun('delete from social_sessions where token_hash = ?', [sha256(token)])
}

export async function destroyAllSessions(userId: string) {
  await sqlRun('delete from social_sessions where user_id = ?', [userId])
}

export function isBanned(user: Pick<SocialUser, 'is_banned'> | null | undefined): boolean {
  return asFlag(user?.is_banned)
}

export function hasPaidBadge(user: Pick<SocialUser, 'username' | 'paid_verified' | 'is_banned'> | null | undefined): boolean {
  if (!user || isBanned(user)) return false
  if (user.username.trim().toLowerCase() === 'snifflz') return true
  return asFlag(user.paid_verified)
}

function adminTokens(): string[] {
  return (process.env.SOCIAL_ADMINS ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
}

/** Admin if the handle is snifflz, or SOCIAL_ADMINS lists the username or fingerprint. */
export function isSocialAdmin(user: Pick<SocialUser, 'username' | 'pgp_fingerprint'> | null | undefined): boolean {
  if (!user) return false
  const username = user.username.trim().toLowerCase()
  if (username === 'snifflz') return true
  const fingerprint = normalizeFingerprint(user.pgp_fingerprint)
  for (const token of adminTokens()) {
    if (token.toLowerCase() === username) return true
    if (normalizeFingerprint(token) === fingerprint) return true
  }
  return false
}

export function publicUser(user: SocialUser) {
  return {
    id: user.id,
    username: user.username,
    pgpFingerprint: user.pgp_fingerprint,
    pgpPublicKey: user.pgp_public_key,
    bio: user.bio,
    createdAt: user.created_at,
    isAdmin: isSocialAdmin(user),
    isBanned: isBanned(user),
    hasAvatar: Boolean(user.avatar_updated_at),
    avatarUpdatedAt: user.avatar_updated_at ?? null,
    hasBanner: Boolean(user.banner_updated_at),
    bannerUpdatedAt: user.banner_updated_at ?? null,
    creatorEnabled: asFlag(user.creator_enabled),
    profileAdult: asFlag(user.profile_adult)
  }
}

export function hashesEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
