import { isBanned, type SocialUser } from './auth'
import { userByUsername } from './accounts'
import { newId, nowIso, sqlAll, sqlGet, sqlRun } from './db'
import {
  NOTIFICATION_ID_RE,
  NOTIFICATION_KINDS,
  NOTIFICATION_TTL_MS,
  PAGE_SIZE,
  type NotificationKind
} from './flags'
import { SocialError } from './http'
import { extractMentions } from './mentions'

export type SocialNotification = {
  id: string
  user_id: string
  actor_id: string
  actor_username: string
  actor_fingerprint: string
  actor_verified?: number | boolean | string | null
  actor_avatar_updated_at?: string | null
  kind: string
  post_id: string | null
  created_at: string
  read_at: string | null
}

function cutoffIso(): string {
  return new Date(Date.now() - NOTIFICATION_TTL_MS).toISOString()
}

export async function pruneOldNotifications(): Promise<void> {
  await sqlRun('delete from social_notifications where created_at < ?', [cutoffIso()])
}

export async function purgeNotificationsForUser(userId: string): Promise<void> {
  await sqlRun('delete from social_notifications where user_id = ? or actor_id = ?', [userId, userId])
}

function isKind(value: string): value is NotificationKind {
  return (NOTIFICATION_KINDS as readonly string[]).includes(value)
}

/** In-app only. Creator subscribe/tip events can call this once those tables exist. */
export async function notifySocial(input: {
  recipientId: string
  actor: SocialUser
  kind: NotificationKind
  postId?: string | null
}): Promise<void> {
  if (!isKind(input.kind)) return
  if (input.recipientId === input.actor.id) return
  if (isBanned(input.actor)) return
  const recipient = await sqlGet<{ id: string; is_banned: number | boolean | string | null }>(
    'select id, is_banned from social_users where id = ?',
    [input.recipientId]
  )
  if (!recipient || isBanned(recipient)) return
  await pruneOldNotifications()
  await sqlRun(
    `insert into social_notifications (id, user_id, actor_id, kind, post_id, created_at, read_at)
     values (?, ?, ?, ?, ?, ?, null)`,
    [newId('ntf'), input.recipientId, input.actor.id, input.kind, input.postId ?? null, nowIso()]
  )
}

export async function notifyPostAudience(
  actor: SocialUser,
  input: { body: string; postId: string; parentAuthorId?: string | null }
): Promise<void> {
  const skip = new Set<string>([actor.id])
  if (input.parentAuthorId) {
    skip.add(input.parentAuthorId)
    await notifySocial({ recipientId: input.parentAuthorId, actor, kind: 'reply', postId: input.postId })
  }
  for (const username of extractMentions(input.body)) {
    const mentioned = await userByUsername(username)
    if (!mentioned || skip.has(mentioned.id) || isBanned(mentioned)) continue
    skip.add(mentioned.id)
    await notifySocial({ recipientId: mentioned.id, actor, kind: 'mention', postId: input.postId })
  }
}

export async function unreadNotificationCount(user: SocialUser): Promise<number> {
  await pruneOldNotifications()
  const row = await sqlGet<{ n: number }>(
    `select count(*) as n from social_notifications n
       join social_users u on u.id = n.actor_id
      where n.user_id = ? and n.read_at is null and u.is_banned = 0 and n.created_at >= ?
        and n.actor_id not in (select muted_id from social_mutes where user_id = ?)`,
    [user.id, cutoffIso(), user.id]
  )
  return Number(row?.n ?? 0)
}

export async function listNotifications(
  user: SocialUser,
  page: number
): Promise<{ items: SocialNotification[]; page: number; hasMore: boolean; unread: number }> {
  await pruneOldNotifications()
  const safePage = Math.max(1, Math.floor(page) || 1)
  const offset = (safePage - 1) * PAGE_SIZE
  const rows = await sqlAll<SocialNotification>(
    `select n.id, n.user_id, n.actor_id, u.username as actor_username, u.pgp_fingerprint as actor_fingerprint,
            u.paid_verified as actor_verified, u.avatar_updated_at as actor_avatar_updated_at,
            n.kind, n.post_id, n.created_at, n.read_at
       from social_notifications n
       join social_users u on u.id = n.actor_id
      where n.user_id = ? and u.is_banned = 0 and n.created_at >= ?
        and n.actor_id not in (select muted_id from social_mutes where user_id = ?)
      order by n.created_at desc
      limit ? offset ?`,
    [user.id, cutoffIso(), user.id, PAGE_SIZE + 1, offset]
  )
  const hasMore = rows.length > PAGE_SIZE
  return {
    items: rows.slice(0, PAGE_SIZE),
    page: safePage,
    hasMore,
    unread: await unreadNotificationCount(user)
  }
}

export async function markNotificationsRead(user: SocialUser, notificationId?: string | null): Promise<void> {
  const now = nowIso()
  if (notificationId) {
    if (!NOTIFICATION_ID_RE.test(notificationId)) throw new SocialError('Notification not found.', 404)
    const row = await sqlGet<{ id: string }>('select id from social_notifications where id = ? and user_id = ?', [
      notificationId,
      user.id
    ])
    if (!row) throw new SocialError('Notification not found.', 404)
    await sqlRun('update social_notifications set read_at = ? where id = ? and user_id = ? and read_at is null', [
      now,
      notificationId,
      user.id
    ])
    return
  }
  await sqlRun('update social_notifications set read_at = ? where user_id = ? and read_at is null', [now, user.id])
}

export function notificationLabel(kind: string): string {
  if (kind === 'like') return 'liked your post'
  if (kind === 'repost') return 'reposted your post'
  if (kind === 'follow') return 'followed you'
  if (kind === 'reply') return 'replied to your post'
  if (kind === 'mention') return 'mentioned you'
  if (kind === 'quote') return 'quoted your post'
  if (kind === 'subscribe') return 'subscribed to you'
  if (kind === 'tip') return 'tipped you'
  return 'sent you an update'
}
