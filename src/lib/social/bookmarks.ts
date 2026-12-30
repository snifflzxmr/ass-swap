import { isBanned, type SocialUser } from './auth'
import { sqlAll, sqlGet, sqlRun, nowIso } from './db'
import { PAGE_SIZE, POST_ID_RE } from './flags'
import { SocialError } from './http'
import { decoratePosts, getPost, type SocialPost, type TimelineItem } from './service'

export async function toggleBookmark(user: SocialUser, postId: string): Promise<{ bookmarked: boolean }> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  if (!POST_ID_RE.test(postId)) throw new SocialError('Post not found.', 404)
  const post = await getPost(postId)
  if (!post || post.deleted_at) throw new SocialError('Post not found.', 404)
  const existing = await sqlGet('select post_id from social_bookmarks where user_id = ? and post_id = ?', [user.id, postId])
  if (existing) {
    await sqlRun('delete from social_bookmarks where user_id = ? and post_id = ?', [user.id, postId])
    return { bookmarked: false }
  }
  await sqlRun('insert into social_bookmarks (user_id, post_id, created_at) values (?, ?, ?)', [user.id, postId, nowIso()])
  return { bookmarked: true }
}

export async function bookmarkTimeline(
  viewer: SocialUser,
  page: number
): Promise<{ posts: TimelineItem[]; page: number; hasMore: boolean }> {
  const safePage = Math.max(1, Math.floor(page) || 1)
  const offset = (safePage - 1) * PAGE_SIZE
  const rows = await sqlAll<SocialPost>(
    `select p.id, p.user_id, p.parent_id, p.body, p.signed_body, p.signature_verified, p.like_count, p.reply_count, p.repost_count,
            p.deleted_at, p.created_at, u.username, u.pgp_fingerprint, u.is_banned as author_banned, u.paid_verified as author_verified,
            u.avatar_updated_at as author_avatar_updated_at
       from social_bookmarks b
       join social_posts p on p.id = b.post_id
       join social_users u on u.id = p.user_id
      where b.user_id = ? and p.deleted_at is null and u.is_banned = 0
      order by b.created_at desc
      limit ? offset ?`,
    [viewer.id, PAGE_SIZE + 1, offset]
  )
  const hasMore = rows.length > PAGE_SIZE
  return { posts: await decoratePosts(rows.slice(0, PAGE_SIZE), viewer), page: safePage, hasMore }
}

export async function purgeBookmarksForUser(userId: string): Promise<void> {
  await sqlRun('delete from social_bookmarks where user_id = ?', [userId])
  await sqlRun('delete from social_bookmarks where post_id in (select id from social_posts where user_id = ?)', [userId])
}
