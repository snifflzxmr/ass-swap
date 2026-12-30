import { asFlag } from '@/lib/bazaar/flags'
import type { SocialUser } from './auth'
import { secretCreatorIdsFor, secretFeedClause } from './access'
import { sqlAll, sqlGet, sqlRun } from './db'
import { PAGE_SIZE, SEARCH_MAX, TRENDING_LIMIT, TRENDING_WINDOW_MS } from './flags'
import { extractHashtags, normalizeTag } from './hashtags'
import { decoratePosts, POST_SELECT, type SocialPost, type TimelineItem } from './service'

function hidesAdult(viewer: SocialUser | null): boolean {
  return Boolean(viewer && asFlag(viewer.hide_18plus))
}

function adultPostClause(viewer: SocialUser | null): string {
  return hidesAdult(viewer) ? ' and coalesce(p.adult, 0) = 0 and coalesce(u.profile_adult, 0) = 0' : ''
}

export type SearchResults = {
  query: string
  people: Array<{ username: string; pgp_fingerprint: string; paid_verified?: number | boolean | string | null; avatar_updated_at?: string | null }>
  tags: Array<{ tag: string; posts: number }>
  posts: TimelineItem[]
}

function cleanQuery(value: string): string {
  return String(value ?? '')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .slice(0, SEARCH_MAX)
}

function likeNeedle(value: string): string {
  return `%${value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`
}

export async function indexPostTags(postId: string, body: string, createdAt: string): Promise<void> {
  await sqlRun('delete from social_post_tags where post_id = ?', [postId])
  for (const tag of extractHashtags(body)) {
    await sqlRun('insert into social_post_tags (post_id, tag, created_at) values (?, ?, ?)', [postId, tag, createdAt])
  }
}

export async function deleteTagsForPost(postId: string): Promise<void> {
  await sqlRun('delete from social_post_tags where post_id = ?', [postId])
}

export async function purgeTagsForUser(userId: string): Promise<void> {
  await sqlRun('delete from social_post_tags where post_id in (select id from social_posts where user_id = ?)', [userId])
}

async function backfillRecentTags(): Promise<void> {
  const rows = await sqlAll<{ id: string; body: string; created_at: string }>(
    `select p.id, p.body, p.created_at
       from social_posts p
      where p.deleted_at is null
        and p.id not in (select post_id from social_post_tags)
      order by p.created_at desc
      limit 200`
  )
  for (const row of rows) {
    if (extractHashtags(row.body).length === 0) continue
    await indexPostTags(row.id, row.body, row.created_at)
  }
}

export async function searchSocial(viewer: SocialUser, rawQuery: string): Promise<SearchResults> {
  const query = cleanQuery(rawQuery)
  if (!query) return { query: '', people: [], tags: [], posts: [] }
  await backfillRecentTags()
  const needle = likeNeedle(query.toLowerCase())
  const tagQuery = normalizeTag(query.replace(/^#/, ''))

  const peopleAdult = hidesAdult(viewer) ? ' and coalesce(profile_adult, 0) = 0' : ''
  const people = await sqlAll<SearchResults['people'][number]>(
    `select username, pgp_fingerprint, paid_verified, avatar_updated_at
       from social_users
      where is_banned = 0 and lower(username) like ? escape '\\'${peopleAdult}
      order by username
      limit 12`,
    [needle]
  )

  const tags = tagQuery
    ? await sqlAll<{ tag: string; posts: number }>(
        `select t.tag, count(*) as posts
           from social_post_tags t
           join social_posts p on p.id = t.post_id
           join social_users u on u.id = p.user_id
          where p.deleted_at is null and u.is_banned = 0 and t.tag like ? escape '\\'
            and coalesce(p.visibility, 'free') <> 'secret' and coalesce(p.hidden_review, 0) = 0${adultPostClause(viewer)}
          group by t.tag
          order by posts desc, t.tag
          limit 12`,
        [`${tagQuery.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`]
      )
    : []

  const filter = secretFeedClause(viewer, await secretCreatorIdsFor(viewer))
  const postRows = await sqlAll<SocialPost>(
    `select ${POST_SELECT}
       from social_posts p join social_users u on u.id = p.user_id
      where p.deleted_at is null and u.is_banned = 0 and ${filter.sql} and lower(p.body) like ? escape '\\'
      order by p.created_at desc
      limit ?`,
    [...filter.params, needle, PAGE_SIZE]
  )

  return {
    query,
    people,
    tags: tags.map(row => ({ tag: row.tag, posts: Number(row.posts) || 0 })),
    posts: await decoratePosts(postRows, viewer)
  }
}

export async function postsForTag(
  viewer: SocialUser,
  rawTag: string,
  page: number
): Promise<{ tag: string; posts: TimelineItem[]; page: number; hasMore: boolean } | null> {
  const tag = normalizeTag(rawTag)
  if (!tag) return null
  await backfillRecentTags()
  const safePage = Math.max(1, Math.floor(page) || 1)
  const offset = (safePage - 1) * PAGE_SIZE
  const filter = secretFeedClause(viewer, await secretCreatorIdsFor(viewer))
  const rows = await sqlAll<SocialPost>(
    `select ${POST_SELECT}
       from social_post_tags t
       join social_posts p on p.id = t.post_id
       join social_users u on u.id = p.user_id
      where t.tag = ? and p.deleted_at is null and u.is_banned = 0 and ${filter.sql}
      order by p.created_at desc
      limit ? offset ?`,
    [tag, ...filter.params, PAGE_SIZE + 1, offset]
  )
  const hasMore = rows.length > PAGE_SIZE
  return { tag, posts: await decoratePosts(rows.slice(0, PAGE_SIZE), viewer), page: safePage, hasMore }
}

export async function trendingTags(
  viewer: SocialUser | null = null,
  limit = TRENDING_LIMIT
): Promise<Array<{ tag: string; posts: number }>> {
  await backfillRecentTags()
  const since = new Date(Date.now() - TRENDING_WINDOW_MS).toISOString()
  const rows = await sqlAll<{ tag: string; posts: number }>(
    `select t.tag, count(*) as posts
       from social_post_tags t
       join social_posts p on p.id = t.post_id
       join social_users u on u.id = p.user_id
      where t.created_at >= ? and p.deleted_at is null and u.is_banned = 0
        and coalesce(p.visibility, 'free') <> 'secret' and coalesce(p.hidden_review, 0) = 0${adultPostClause(viewer)}
      group by t.tag
      order by posts desc, t.tag
      limit ?`,
    [since, limit]
  )
  return rows.map(row => ({ tag: row.tag, posts: Number(row.posts) || 0 }))
}

export async function tagExists(tag: string): Promise<boolean> {
  const row = await sqlGet<{ tag: string }>('select tag from social_post_tags where tag = ? limit 1', [tag])
  return Boolean(row)
}
