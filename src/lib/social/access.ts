import { asFlag } from '@/lib/bazaar/flags'
import { isSocialAdmin, type SocialUser } from './auth'
import { nowIso, sqlAll, sqlGet } from './db'
import type { PostVisibility } from './flags'

export type AccessPost = {
  id: string
  user_id: string
  visibility?: string | null
  ppv_with_sub?: number | boolean | string | null
  hidden_review?: number | boolean | string | null
}

export function postVisibility(value: string | null | undefined): PostVisibility {
  if (value === 'subscribers' || value === 'ppv' || value === 'secret') return value
  return 'free'
}

export async function hasActiveSubscription(viewerId: string, creatorId: string, now = nowIso()): Promise<boolean> {
  const row = await sqlGet<{ expires_at: string }>(
    'select expires_at from social_subscriptions where subscriber_id = ? and creator_id = ?',
    [viewerId, creatorId]
  )
  return Boolean(row && row.expires_at > now)
}

export async function hasSecretAccess(viewer: SocialUser | null, creatorId: string, now = nowIso()): Promise<boolean> {
  if (!viewer) return false
  if (viewer.id === creatorId) return true
  if (isSocialAdmin(viewer)) return true
  const bought = await sqlGet<{ expires_at: string | null }>(
    'select expires_at from social_secret_access where buyer_id = ? and creator_id = ?',
    [viewer.id, creatorId]
  )
  if (bought && (bought.expires_at == null || bought.expires_at === '' || bought.expires_at > now)) return true
  const creator = await sqlGet<{ secret_with_sub: number | boolean | string | null }>(
    'select secret_with_sub from social_users where id = ?',
    [creatorId]
  )
  if (asFlag(creator?.secret_with_sub) && (await hasActiveSubscription(viewer.id, creatorId, now))) return true
  return false
}

export async function hasPpvUnlock(viewerId: string, postId: string): Promise<boolean> {
  return Boolean(await sqlGet('select post_id from social_unlocks where buyer_id = ? and post_id = ?', [viewerId, postId]))
}

export async function viewerCanSeeSecretPost(viewer: SocialUser | null, post: AccessPost): Promise<boolean> {
  if (postVisibility(post.visibility) !== 'secret') return true
  return hasSecretAccess(viewer, post.user_id)
}

export async function viewerCanSeePost(viewer: SocialUser | null, post: AccessPost): Promise<boolean> {
  if (asFlag(post.hidden_review)) {
    if (!viewer) return false
    if (viewer.id === post.user_id || isSocialAdmin(viewer)) return true
    return false
  }
  return viewerCanSeeSecretPost(viewer, post)
}

export async function viewerCanReadPostBody(viewer: SocialUser | null, post: AccessPost): Promise<boolean> {
  if (!(await viewerCanSeePost(viewer, post))) return false
  if (!viewer) return postVisibility(post.visibility) === 'free'
  if (viewer.id === post.user_id || isSocialAdmin(viewer)) return true
  const visibility = postVisibility(post.visibility)
  if (visibility === 'free' || visibility === 'secret') return true
  if (visibility === 'subscribers') return hasActiveSubscription(viewer.id, post.user_id)
  if (await hasPpvUnlock(viewer.id, post.id)) return true
  if (asFlag(post.ppv_with_sub) && (await hasActiveSubscription(viewer.id, post.user_id))) return true
  return false
}

export async function secretCreatorIdsFor(viewer: SocialUser | null): Promise<Set<string>> {
  const ids = new Set<string>()
  if (!viewer) return ids
  ids.add(viewer.id)
  if (isSocialAdmin(viewer)) {
    const creators = await sqlAll<{ id: string }>('select id from social_users')
    for (const row of creators) ids.add(row.id)
    return ids
  }
  const now = nowIso()
  const bought = await sqlAll<{ creator_id: string; expires_at: string | null }>(
    'select creator_id, expires_at from social_secret_access where buyer_id = ?',
    [viewer.id]
  )
  for (const row of bought) {
    if (row.expires_at == null || row.expires_at === '' || row.expires_at > now) ids.add(row.creator_id)
  }
  const included = await sqlAll<{ creator_id: string }>(
    `select s.creator_id
       from social_subscriptions s
       join social_users u on u.id = s.creator_id
      where s.subscriber_id = ? and s.expires_at > ? and u.secret_with_sub = 1`,
    [viewer.id, now]
  )
  for (const row of included) ids.add(row.creator_id)
  return ids
}

export function secretFeedClause(viewer: SocialUser | null, allowed: Set<string>): { sql: string; params: string[] } {
  if (viewer && isSocialAdmin(viewer)) return { sql: '1 = 1', params: [] }
  const ids = [...allowed]
  if (ids.length === 0) {
    return {
      sql: `(coalesce(p.visibility, 'free') <> 'secret' and coalesce(p.hidden_review, 0) = 0)`,
      params: []
    }
  }
  const placeholders = ids.map(() => '?').join(',')
  return {
    sql: `(
      (coalesce(p.hidden_review, 0) = 0 or p.user_id = ?)
      and (coalesce(p.visibility, 'free') <> 'secret' or p.user_id in (${placeholders}))
    )`,
    params: viewer ? [viewer.id, ...ids] : ids
  }
}
