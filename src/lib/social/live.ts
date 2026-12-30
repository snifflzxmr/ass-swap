import { POST_ID_RE, USERNAME_RE } from './flags'
import type { SocialUser } from './auth'
import { secretCreatorIdsFor, secretFeedClause, viewerCanSeePost } from './access'
import { sqlAll, sqlGet } from './db'
import { userByUsername } from './accounts'

export type LivePostState = {
  like_count: number
  repost_count: number
  reply_count: number
  liked: boolean
  reposted: boolean
}

export type LiveSnapshot = {
  posts: Record<string, LivePostState>
  user: { username: string; followers: number; following: number; isFollowing: boolean } | null
  newPosts: number
  unreadNotifications: number
}

function parseIds(raw: string | null): string[] {
  return String(raw ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(id => POST_ID_RE.test(id))
    .slice(0, 40)
}

export async function liveSnapshot(
  viewer: SocialUser,
  input: { posts?: string | null; user?: string | null; feed?: string | null; since?: string | null }
): Promise<LiveSnapshot> {
  const ids = parseIds(input.posts ?? null)
  const posts: Record<string, LivePostState> = {}
  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',')
    const rows = await sqlAll<{
      id: string
      user_id: string
      like_count: number
      repost_count: number
      reply_count: number
      visibility: string | null
      hidden_review: number | null
    }>(
      `select p.id, p.user_id, p.like_count, p.repost_count, p.reply_count, p.visibility, p.hidden_review
         from social_posts p join social_users u on u.id = p.user_id
        where p.id in (${placeholders}) and p.deleted_at is null and u.is_banned = 0`,
      ids
    )
    const liked = new Set<string>()
    const reposted = new Set<string>()
    const likeRows = await sqlAll<{ post_id: string }>(
      `select post_id from social_likes where user_id = ? and post_id in (${placeholders})`,
      [viewer.id, ...ids]
    )
    for (const row of likeRows) liked.add(row.post_id)
    const repostRows = await sqlAll<{ post_id: string }>(
      `select post_id from social_reposts where user_id = ? and post_id in (${placeholders})`,
      [viewer.id, ...ids]
    )
    for (const row of repostRows) reposted.add(row.post_id)
    for (const row of rows) {
      if (!(await viewerCanSeePost(viewer, row))) continue
      posts[row.id] = {
        like_count: Number(row.like_count) || 0,
        repost_count: Number(row.repost_count) || 0,
        reply_count: Number(row.reply_count) || 0,
        liked: liked.has(row.id),
        reposted: reposted.has(row.id)
      }
    }
  }

  let user: LiveSnapshot['user'] = null
  const username = String(input.user ?? '')
    .trim()
    .toLowerCase()
  if (username && USERNAME_RE.test(username)) {
    const profile = await userByUsername(username)
    if (profile) {
      const followers = await sqlGet<{ n: number }>('select count(*) as n from social_follows where followee_id = ?', [profile.id])
      const following = await sqlGet<{ n: number }>('select count(*) as n from social_follows where follower_id = ?', [profile.id])
      const isFollowing = Boolean(
        await sqlGet('select follower_id from social_follows where follower_id = ? and followee_id = ?', [viewer.id, profile.id])
      )
      user = {
        username: profile.username,
        followers: Number(followers?.n ?? 0),
        following: Number(following?.n ?? 0),
        isFollowing
      }
    }
  }

  let newPosts = 0
  const since = String(input.since ?? '').trim()
  const feed = input.feed === 'following' ? 'following' : input.feed === 'global' ? 'global' : ''
  if (feed && since) {
    const filter = secretFeedClause(viewer, await secretCreatorIdsFor(viewer))
    if (feed === 'following') {
      const row = await sqlGet<{ n: number }>(
        `select count(*) as n
           from social_posts p join social_users u on u.id = p.user_id
          where p.parent_id is null and p.deleted_at is null and u.is_banned = 0
            and ${filter.sql}
            and p.created_at > ?
            and (p.user_id = ? or p.user_id in (select followee_id from social_follows where follower_id = ?))`,
        [...filter.params, since, viewer.id, viewer.id]
      )
      newPosts = Number(row?.n ?? 0)
    } else {
      const row = await sqlGet<{ n: number }>(
        `select count(*) as n
           from social_posts p join social_users u on u.id = p.user_id
          where p.parent_id is null and p.deleted_at is null and u.is_banned = 0
            and ${filter.sql}
            and p.created_at > ?`,
        [...filter.params, since]
      )
      newPosts = Number(row?.n ?? 0)
    }
  }

  const { unreadNotificationCount } = await import('./notifications')
  const unreadNotifications = await unreadNotificationCount(viewer)

  return { posts, user, newPosts, unreadNotifications }
}
