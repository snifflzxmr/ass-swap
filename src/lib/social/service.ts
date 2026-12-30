import { asFlag } from '@/lib/bazaar/flags'
import { isBanned, isSocialAdmin, type SocialUser } from './auth'
import {
  postVisibility,
  secretCreatorIdsFor,
  secretFeedClause,
  viewerCanReadPostBody,
  viewerCanSeePost
} from './access'
import { monetizationOpen, parseUsd } from './creator'
import { newId, nowIso, sqlAll, sqlGet, sqlRun } from './db'
import { PAGE_SIZE, POST_ID_RE, POST_MAX, POST_VISIBILITIES, type PostVisibility } from './flags'
import { SocialError, boundedText, looksLikeSeed } from './http'
import { verifySignedPost } from './pgp'
import { userByUsername } from './accounts'

export type SocialPost = {
  id: string
  user_id: string
  parent_id: string | null
  quote_id: string | null
  body: string
  signed_body: string | null
  signature_verified: number | boolean | string | null
  like_count: number
  reply_count: number
  repost_count: number
  deleted_at: string | null
  created_at: string
  edited_at: string | null
  username: string
  pgp_fingerprint: string
  author_banned: number | boolean | string | null
  author_verified: number | boolean | string | null
  author_avatar_updated_at?: string | null
  visibility?: string | null
  ppv_usd?: string | null
  ppv_with_sub?: number | boolean | string | null
  adult?: number | boolean | string | null
  hidden_review?: number | boolean | string | null
  author_adult?: number | boolean | string | null
}

export type QuotePreview = {
  id: string
  username: string
  body: string
  created_at: string
  unavailable: boolean
  hidden?: 'muted' | 'adult' | null
  media: Array<{ id: string; kind: 'image' | 'gif' | 'video'; contentType: string; href: string }>
}

export type TimelineItem = SocialPost & {
  liked: boolean
  reposted: boolean
  followingAuthor: boolean
  bookmarked: boolean
  isAdmin: boolean
  verified: boolean
  paidBadge: boolean
  poll: import('./polls').PollView | null
  edited: boolean
  quote: QuotePreview | null
  locked: boolean
  adult: boolean
  visibility: PostVisibility
  media: Array<{ id: string; kind: 'image' | 'gif' | 'video'; contentType: string; href: string; preview?: boolean }>
}

export const POST_SELECT = `p.id, p.user_id, p.parent_id, p.quote_id, p.body, p.signed_body, p.signature_verified, p.like_count, p.reply_count, p.repost_count,
            p.deleted_at, p.created_at, p.edited_at, p.visibility, p.ppv_usd, p.ppv_with_sub, p.adult, p.hidden_review,
            u.username, u.pgp_fingerprint, u.is_banned as author_banned, u.paid_verified as author_verified,
            u.avatar_updated_at as author_avatar_updated_at, u.profile_adult as author_adult`

function assertCanWrite(user: SocialUser) {
  if (isBanned(user)) throw new SocialError('This account is banned and cannot post.', 403)
}

function cleanBody(value: string, allowEmpty = false): string {
  const text = boundedText(value, POST_MAX)
  if (!text && !allowEmpty) throw new SocialError('Write something first.', 400)
  if (text.length > POST_MAX) throw new SocialError(`Posts must be ${POST_MAX} characters or fewer.`, 400)
  if (looksLikeSeed(text) || text.toUpperCase().includes('BEGIN PGP PRIVATE KEY')) {
    throw new SocialError('Do not paste a seed phrase or private key.', 400)
  }
  return text
}

async function insertPost(
  user: SocialUser,
  body: string,
  parentId: string | null,
  quoteId: string | null,
  signedBody: string | null,
  verified: boolean,
  extra: { visibility: PostVisibility; ppvUsd: string | null; ppvWithSub: boolean; adult: boolean }
) {
  const id = newId('pst')
  await sqlRun(
    `insert into social_posts (id, user_id, parent_id, quote_id, body, signed_body, signature_verified, created_at, visibility, ppv_usd, ppv_with_sub, adult)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, user.id, parentId, quoteId, body, signedBody, verified ? 1 : 0, nowIso(), extra.visibility, extra.ppvUsd, extra.ppvWithSub ? 1 : 0, extra.adult ? 1 : 0]
  )
  if (parentId) {
    await sqlRun('update social_posts set reply_count = reply_count + 1 where id = ?', [parentId])
  }
  return id
}

function parseVisibility(user: SocialUser, input: { visibility?: string; ppvUsd?: string; ppvWithSub?: string; adult?: string }, reply: boolean) {
  const adult = input.adult === '1' || input.adult === 'on'
  if (reply) return { visibility: 'free' as const, ppvUsd: null, ppvWithSub: false, adult }
  const raw = String(input.visibility ?? 'free')
  const visibility = POST_VISIBILITIES.includes(raw as PostVisibility) ? (raw as PostVisibility) : 'free'
  if (visibility !== 'free' && !monetizationOpen(user)) {
    throw new SocialError('Turn on creator sales in Settings before posting paid content.', 400)
  }
  let ppvUsd: string | null = null
  if (visibility === 'ppv') ppvUsd = parseUsd(input.ppvUsd, 'unlock price')
  return {
    visibility,
    ppvUsd,
    ppvWithSub: visibility === 'ppv' && (input.ppvWithSub === '1' || input.ppvWithSub === 'on'),
    adult
  }
}

export async function createPost(
  user: SocialUser,
  input: {
    body?: string
    signedBody?: string
    parentId?: string | null
    quoteId?: string | null
    files?: File[]
    uploadIds?: string[]
    pollOptions?: string[]
    pollDuration?: string
    visibility?: string
    ppvUsd?: string
    ppvWithSub?: string
    adult?: string
  }
) {
  assertCanWrite(user)
  let parentId: string | null = null
  let quoteId: string | null = null
  if (input.parentId) {
    if (!POST_ID_RE.test(input.parentId)) throw new SocialError('Post not found.', 404)
    const parent = await getPost(input.parentId)
    if (!parent || parent.deleted_at) throw new SocialError('Post not found.', 404)
    if (!(await viewerCanSeePost(user, parent))) throw new SocialError('Post not found.', 404)
    parentId = parent.parent_id ? parent.parent_id : parent.id
  }
  if (input.quoteId) {
    if (parentId) throw new SocialError('A reply cannot quote another post.', 400)
    if (!POST_ID_RE.test(input.quoteId)) throw new SocialError('Post not found.', 404)
    const quoted = await getPost(input.quoteId)
    if (!quoted || quoted.deleted_at || isBanned({ is_banned: quoted.author_banned })) {
      throw new SocialError('Post not found.', 404)
    }
    if (!(await viewerCanSeePost(user, quoted)) || !(await viewerCanReadPostBody(user, quoted))) {
      throw new SocialError('Post not found.', 404)
    }
    quoteId = quoted.id
  }
  const { cleanPollOptions } = await import('./polls')
  const pollOptions = cleanPollOptions(input.pollOptions ?? [])
  if (pollOptions.length && parentId) throw new SocialError('A reply cannot include a poll.', 400)
  if (pollOptions.length && !String(input.pollDuration ?? '').trim()) throw new SocialError('Choose a poll duration.', 400)
  const extra = parseVisibility(user, input, Boolean(parentId))
  const files = (input.files ?? []).filter(file => file.size > 0)
  const uploadIds = (input.uploadIds ?? []).map(value => value.trim()).filter(Boolean)
  const hasMedia = files.length > 0 || uploadIds.length > 0
  const signed = String(input.signedBody ?? '').trim()
  let id: string
  if (signed) {
    const clear = await verifySignedPost(user.pgp_public_key, signed)
    const body = cleanBody(clear, hasMedia)
    id = await insertPost(user, body, parentId, quoteId, signed, true, extra)
  } else {
    id = await insertPost(user, cleanBody(String(input.body ?? ''), hasMedia), parentId, quoteId, null, false, extra)
  }
  if (hasMedia) {
    const { attachMedia, attachReadyUploads, deleteMediaForPost } = await import('./media')
    try {
      if (uploadIds.length) await attachReadyUploads(id, user, uploadIds)
      if (files.length) await attachMedia(id, user.id, files)
    } catch (error) {
      await deleteMediaForPost(id)
      await sqlRun('update social_posts set deleted_at = ? where id = ?', [nowIso(), id])
      throw error
    }
  }
  if (pollOptions.length) {
    const { createPollForPost, deletePollsForPost } = await import('./polls')
    try {
      await createPollForPost(id, pollOptions, String(input.pollDuration ?? ''))
    } catch (error) {
      await deletePollsForPost(id)
      await sqlRun('update social_posts set deleted_at = ? where id = ?', [nowIso(), id])
      throw error
    }
  }
  const stored = await getPost(id)
  if (stored) {
    const { indexPostTags } = await import('./search')
    await indexPostTags(id, stored.body, stored.created_at)
  }
  const parent = parentId ? await getPost(parentId) : null
  const { notifyPostAudience, notifySocial } = await import('./notifications')
  await notifyPostAudience(user, {
    body: stored?.body ?? '',
    postId: id,
    parentAuthorId: parent?.user_id ?? null
  })
  if (quoteId) {
    const quoted = await getPost(quoteId)
    if (quoted) await notifySocial({ recipientId: quoted.user_id, actor: user, kind: 'quote', postId: id })
  }
  return id
}

export async function getPost(id: string): Promise<SocialPost | null> {
  if (!POST_ID_RE.test(id)) return null
  return (
    (await sqlGet<SocialPost>(
      `select ${POST_SELECT}
         from social_posts p join social_users u on u.id = p.user_id
        where p.id = ?`,
      [id]
    )) ?? null
  )
}

export async function deletePost(actor: SocialUser, postId: string) {
  const post = await getPost(postId)
  if (!post || post.deleted_at) throw new SocialError('Post not found.', 404)
  if (!(await viewerCanSeePost(actor, post)) && !isSocialAdmin(actor)) throw new SocialError('Post not found.', 404)
  if (post.user_id !== actor.id && !isSocialAdmin(actor)) throw new SocialError('You cannot delete that post.', 403)
  await sqlRun('update social_posts set deleted_at = ? where id = ?', [nowIso(), postId])
  const { deleteMediaForPost } = await import('./media')
  await deleteMediaForPost(postId)
  const { deleteTagsForPost } = await import('./search')
  await deleteTagsForPost(postId)
  const { deletePollsForPost } = await import('./polls')
  await deletePollsForPost(postId)
  if (isSocialAdmin(actor)) {
    await sqlRun(`update social_reports set status = 'resolved' where target_type = 'post' and target_id = ? and status = 'open'`, [postId])
  }
}

/** Hard-delete a banned account's quote posts. Other people's quotes of those posts stay and render as unavailable. */
export async function purgeQuotesForUser(userId: string): Promise<void> {
  const quotes = await sqlAll<{ id: string }>(
    'select id from social_posts where user_id = ? and quote_id is not null',
    [userId]
  )
  if (quotes.length === 0) return
  const ids = quotes.map(row => row.id)
  const placeholders = ids.map(() => '?').join(',')
  await sqlRun(`delete from social_likes where post_id in (${placeholders})`, ids)
  await sqlRun(`delete from social_reposts where post_id in (${placeholders})`, ids)
  await sqlRun(`delete from social_bookmarks where post_id in (${placeholders})`, ids)
  await sqlRun(`delete from social_post_tags where post_id in (${placeholders})`, ids)
  const { deletePollsForPost } = await import('./polls')
  for (const id of ids) await deletePollsForPost(id)
  await sqlRun(`delete from social_notifications where post_id in (${placeholders})`, ids)
  await sqlRun(`delete from social_reports where target_type = 'post' and target_id in (${placeholders})`, ids)
  const { deleteMediaForPost } = await import('./media')
  for (const id of ids) await deleteMediaForPost(id)
  await sqlRun(`delete from social_posts where id in (${placeholders})`, ids)
}

export async function decoratePosts(rows: SocialPost[], viewer: SocialUser | null): Promise<TimelineItem[]> {
  return decorate(rows, viewer)
}

async function decorate(rows: SocialPost[], viewer: SocialUser | null): Promise<TimelineItem[]> {
  if (rows.length === 0) return []
  const ids = rows.map(row => row.id)
  const placeholders = ids.map(() => '?').join(',')
  const liked = new Set<string>()
  const reposted = new Set<string>()
  const following = new Set<string>()
  const bookmarked = new Set<string>()
  if (viewer) {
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
    const followRows = await sqlAll<{ followee_id: string }>('select followee_id from social_follows where follower_id = ?', [viewer.id])
    for (const row of followRows) following.add(row.followee_id)
    const bookmarkRows = await sqlAll<{ post_id: string }>(
      `select post_id from social_bookmarks where user_id = ? and post_id in (${placeholders})`,
      [viewer.id, ...ids]
    )
    for (const row of bookmarkRows) bookmarked.add(row.post_id)
  }
  const { muteStateFor, postHiddenByMute, quoteHiddenReason } = await import('./mutes')
  const muteState = await muteStateFor(viewer)
  const { pollLabelsForPosts, pollsForPosts } = await import('./polls')
  const pollLabels = await pollLabelsForPosts(ids)
  const visible: SocialPost[] = []
  for (const row of rows) {
    if (row.deleted_at || asFlag(row.author_banned)) continue
    if (postHiddenByMute(row, viewer, muteState, pollLabels.get(row.id) ?? [])) continue
    if (!(await viewerCanSeePost(viewer, row))) continue
    visible.push(row)
  }
  const access = new Map<string, { locked: boolean }>()
  const readable = new Map<string, boolean>()
  for (const row of visible) {
    const canRead = await viewerCanReadPostBody(viewer, row)
    readable.set(row.id, canRead)
    access.set(row.id, { locked: !canRead })
  }
  const { mediaForPosts } = await import('./media')
  const media = await mediaForPosts(
    visible.map(row => row.id),
    access
  )
  const polls = await pollsForPosts(
    visible.filter(row => readable.get(row.id) === true).map(row => row.id),
    viewer
  )
  const quoteIds = [
    ...new Set(
      visible
        .filter(row => readable.get(row.id) === true)
        .map(row => row.quote_id)
        .filter((id): id is string => Boolean(id))
    )
  ]
  const quotes = new Map<string, QuotePreview>()
  if (quoteIds.length) {
    const quotePlaceholders = quoteIds.map(() => '?').join(',')
    const quotedRows = await sqlAll<SocialPost>(
      `select ${POST_SELECT}
         from social_posts p join social_users u on u.id = p.user_id
        where p.id in (${quotePlaceholders})`,
      quoteIds
    )
    const quotedLabels = await pollLabelsForPosts(quoteIds)
    const readableQuoted: SocialPost[] = []
    for (const quoted of quotedRows) {
      if (quoted.deleted_at || asFlag(quoted.author_banned)) continue
      if (quoteHiddenReason(quoted, viewer, muteState, quotedLabels.get(quoted.id) ?? [])) continue
      if (!(await viewerCanSeePost(viewer, quoted)) || !(await viewerCanReadPostBody(viewer, quoted))) continue
      readableQuoted.push(quoted)
    }
    const quotedMedia = await mediaForPosts(readableQuoted.map(row => row.id))
    for (const id of quoteIds) {
      const quoted = quotedRows.find(row => row.id === id)
      const hidden = quoted ? quoteHiddenReason(quoted, viewer, muteState, quotedLabels.get(quoted.id) ?? []) : null
      if (hidden) {
        quotes.set(id, { id, username: '', body: '', created_at: '', unavailable: true, hidden, media: [] })
        continue
      }
      const readableQuote = readableQuoted.find(row => row.id === id)
      if (!readableQuote) {
        quotes.set(id, { id, username: '', body: '', created_at: '', unavailable: true, media: [] })
        continue
      }
      quotes.set(id, {
        id: readableQuote.id,
        username: readableQuote.username,
        body: readableQuote.body,
        created_at: readableQuote.created_at,
        unavailable: false,
        hidden: null,
        media: quotedMedia.get(readableQuote.id) ?? []
      })
    }
  }
  return visible.map(row => {
    const canRead = readable.get(row.id) === true
    return {
      ...row,
      body: canRead ? row.body : '',
      signed_body: canRead ? row.signed_body : null,
      liked: liked.has(row.id),
      reposted: reposted.has(row.id),
      followingAuthor: following.has(row.user_id),
      bookmarked: bookmarked.has(row.id),
      isAdmin: isSocialAdmin({ username: row.username, pgp_fingerprint: row.pgp_fingerprint }),
      verified: asFlag(row.signature_verified),
      paidBadge: row.username === 'snifflz' || asFlag(row.author_verified),
      poll: canRead ? polls.get(row.id) ?? null : null,
      edited: Boolean(row.edited_at),
      quote: canRead && row.quote_id ? quotes.get(row.quote_id) ?? { id: row.quote_id, username: '', body: '', created_at: '', unavailable: true, media: [] } : null,
      locked: !canRead,
      adult: asFlag(row.adult) || asFlag(row.author_adult),
      visibility: postVisibility(row.visibility),
      media: media.get(row.id) ?? []
    }
  })
}

export type SocialMember = {
  username: string
  pgp_fingerprint: string
  created_at: string
  paid_verified?: number | boolean | string | null
  avatar_updated_at?: string | null
}

export async function newestMembers(limit = 6): Promise<SocialMember[]> {
  return sqlAll<SocialMember>(
    `select username, pgp_fingerprint, created_at, paid_verified, avatar_updated_at from social_users
      where is_banned = 0
      order by created_at desc
      limit ?`,
    [limit]
  )
}

export async function suggestedMembers(viewer: SocialUser | null, limit = 6): Promise<SocialMember[]> {
  if (!viewer) return newestMembers(limit)
  return sqlAll<SocialMember>(
    `select username, pgp_fingerprint, created_at, paid_verified, avatar_updated_at from social_users
      where is_banned = 0 and id <> ?
        and id not in (select followee_id from social_follows where follower_id = ?)
      order by created_at desc
      limit ?`,
    [viewer.id, viewer.id, limit]
  )
}

async function feedFilter(viewer: SocialUser | null) {
  return secretFeedClause(viewer, await secretCreatorIdsFor(viewer))
}

export async function activePosts(viewer: SocialUser | null, limit = 5): Promise<TimelineItem[]> {
  const filter = await feedFilter(viewer)
  const rows = await sqlAll<SocialPost>(
    `select ${POST_SELECT}
       from social_posts p join social_users u on u.id = p.user_id
      where p.parent_id is null and p.deleted_at is null and u.is_banned = 0
        and ${filter.sql}
        and (p.like_count + p.reply_count + p.repost_count) > 0
      order by (p.like_count + p.reply_count + p.repost_count) desc, p.created_at desc
      limit ?`,
    [...filter.params, limit]
  )
  return decorate(rows, viewer)
}

export async function globalTimeline(viewer: SocialUser | null, page: number): Promise<{ posts: TimelineItem[]; page: number; hasMore: boolean }> {
  const safePage = Math.max(1, Math.floor(page) || 1)
  const offset = (safePage - 1) * PAGE_SIZE
  const filter = await feedFilter(viewer)
  const rows = await sqlAll<SocialPost>(
    `select ${POST_SELECT}
       from social_posts p join social_users u on u.id = p.user_id
      where p.parent_id is null and p.deleted_at is null and u.is_banned = 0
        and ${filter.sql}
      order by p.created_at desc
      limit ? offset ?`,
    [...filter.params, PAGE_SIZE + 1, offset]
  )
  const hasMore = rows.length > PAGE_SIZE
  return { posts: await decorate(rows.slice(0, PAGE_SIZE), viewer), page: safePage, hasMore }
}

export async function followingTimeline(viewer: SocialUser, page: number): Promise<{ posts: TimelineItem[]; page: number; hasMore: boolean }> {
  const safePage = Math.max(1, Math.floor(page) || 1)
  const offset = (safePage - 1) * PAGE_SIZE
  const filter = await feedFilter(viewer)
  const rows = await sqlAll<SocialPost>(
    `select ${POST_SELECT}
       from social_posts p join social_users u on u.id = p.user_id
      where p.parent_id is null and p.deleted_at is null and u.is_banned = 0
        and ${filter.sql}
        and (p.user_id = ? or p.user_id in (select followee_id from social_follows where follower_id = ?))
      order by p.created_at desc
      limit ? offset ?`,
    [...filter.params, viewer.id, viewer.id, PAGE_SIZE + 1, offset]
  )
  const hasMore = rows.length > PAGE_SIZE
  return { posts: await decorate(rows.slice(0, PAGE_SIZE), viewer), page: safePage, hasMore }
}

export async function profilePosts(
  username: string,
  viewer: SocialUser | null,
  page: number,
  tab: 'all' | 'media' | 'locked' | 'secret' = 'all'
) {
  const user = await userByUsername(username)
  if (!user || (isBanned(user) && !isSocialAdmin(viewer))) return null
  const safePage = Math.max(1, Math.floor(page) || 1)
  const offset = (safePage - 1) * PAGE_SIZE
  const filter = await feedFilter(viewer)
  let extra = `and coalesce(p.visibility, 'free') <> 'secret'`
  if (tab === 'media') extra += ' and exists (select 1 from social_media m where m.post_id = p.id)'
  if (tab === 'locked') extra += ` and p.visibility in ('subscribers', 'ppv')`
  if (tab === 'secret') extra = ` and p.visibility = 'secret'`
  const rows = await sqlAll<SocialPost>(
    `select ${POST_SELECT}
       from social_posts p join social_users u on u.id = p.user_id
      where p.user_id = ? and p.parent_id is null and p.deleted_at is null
        and ${filter.sql}
        ${extra}
      order by p.created_at desc
      limit ? offset ?`,
    [user.id, ...filter.params, PAGE_SIZE + 1, offset]
  )
  const hasMore = rows.length > PAGE_SIZE
  const followers = await sqlGet<{ n: number }>('select count(*) as n from social_follows where followee_id = ?', [user.id])
  const following = await sqlGet<{ n: number }>('select count(*) as n from social_follows where follower_id = ?', [user.id])
  const isFollowing = viewer
    ? Boolean(await sqlGet('select follower_id from social_follows where follower_id = ? and followee_id = ?', [viewer.id, user.id]))
    : false
  return {
    user,
    posts: await decorate(rows.slice(0, PAGE_SIZE), viewer),
    page: safePage,
    hasMore,
    followers: Number(followers?.n ?? 0),
    following: Number(following?.n ?? 0),
    isFollowing
  }
}

export async function threadFor(postId: string, viewer: SocialUser | null) {
  const post = await getPost(postId)
  if (!post || post.deleted_at || asFlag(post.author_banned)) return null
  if (!(await viewerCanSeePost(viewer, post))) return null
  const rootId = post.parent_id ?? post.id
  const root = post.parent_id ? await getPost(rootId) : post
  if (!root || root.deleted_at) return null
  if (!(await viewerCanSeePost(viewer, root))) return null
  const replies = await sqlAll<SocialPost>(
    `select ${POST_SELECT}
       from social_posts p join social_users u on u.id = p.user_id
      where p.parent_id = ? and p.deleted_at is null and u.is_banned = 0
      order by p.created_at asc`,
    [root.id]
  )
  const [rootItem] = await decorate([root], viewer)
  if (!rootItem) return null
  return { root: rootItem, replies: await decorate(replies, viewer) }
}

export async function toggleLike(user: SocialUser, postId: string): Promise<{ liked: boolean; like_count: number }> {
  assertCanWrite(user)
  const post = await getPost(postId)
  if (!post || post.deleted_at) throw new SocialError('Post not found.', 404)
  const existing = await sqlGet('select post_id from social_likes where user_id = ? and post_id = ?', [user.id, postId])
  if (existing) {
    await sqlRun('delete from social_likes where user_id = ? and post_id = ?', [user.id, postId])
    await sqlRun('update social_posts set like_count = case when like_count > 0 then like_count - 1 else 0 end where id = ?', [postId])
  } else {
    if (!(await viewerCanSeePost(user, post))) throw new SocialError('Post not found.', 404)
    await sqlRun('insert into social_likes (user_id, post_id, created_at) values (?, ?, ?)', [user.id, postId, nowIso()])
    await sqlRun('update social_posts set like_count = like_count + 1 where id = ?', [postId])
    const { notifySocial } = await import('./notifications')
    await notifySocial({ recipientId: post.user_id, actor: user, kind: 'like', postId })
  }
  const next = await sqlGet<{ like_count: number }>('select like_count from social_posts where id = ?', [postId])
  return { liked: !existing, like_count: Number(next?.like_count ?? 0) }
}

export async function toggleRepost(user: SocialUser, postId: string): Promise<{ reposted: boolean; repost_count: number }> {
  assertCanWrite(user)
  const post = await getPost(postId)
  if (!post || post.deleted_at || post.parent_id) throw new SocialError('Post not found.', 404)
  if (!(await viewerCanSeePost(user, post))) throw new SocialError('Post not found.', 404)
  const existing = await sqlGet('select post_id from social_reposts where user_id = ? and post_id = ?', [user.id, postId])
  if (existing) {
    await sqlRun('delete from social_reposts where user_id = ? and post_id = ?', [user.id, postId])
    await sqlRun('update social_posts set repost_count = case when repost_count > 0 then repost_count - 1 else 0 end where id = ?', [postId])
  } else {
    await sqlRun('insert into social_reposts (user_id, post_id, created_at) values (?, ?, ?)', [user.id, postId, nowIso()])
    await sqlRun('update social_posts set repost_count = repost_count + 1 where id = ?', [postId])
    const { notifySocial } = await import('./notifications')
    await notifySocial({ recipientId: post.user_id, actor: user, kind: 'repost', postId })
  }
  const next = await sqlGet<{ repost_count: number }>('select repost_count from social_posts where id = ?', [postId])
  return { reposted: !existing, repost_count: Number(next?.repost_count ?? 0) }
}

async function followCounts(userId: string): Promise<{ followers: number; followingCount: number }> {
  const followers = await sqlGet<{ n: number }>('select count(*) as n from social_follows where followee_id = ?', [userId])
  const following = await sqlGet<{ n: number }>('select count(*) as n from social_follows where follower_id = ?', [userId])
  return { followers: Number(followers?.n ?? 0), followingCount: Number(following?.n ?? 0) }
}

export async function followUser(
  user: SocialUser,
  username: string
): Promise<{ isFollowing: boolean; followers: number; followingCount: number }> {
  assertCanWrite(user)
  const target = await userByUsername(username)
  if (!target || isBanned(target)) throw new SocialError('User not found.', 404)
  if (target.id === user.id) throw new SocialError('You cannot follow yourself.', 400)
  const existing = await sqlGet('select follower_id from social_follows where follower_id = ? and followee_id = ?', [user.id, target.id])
  if (!existing) {
    await sqlRun('insert into social_follows (follower_id, followee_id, created_at) values (?, ?, ?)', [user.id, target.id, nowIso()])
    const { notifySocial } = await import('./notifications')
    await notifySocial({ recipientId: target.id, actor: user, kind: 'follow' })
  }
  return { isFollowing: true, ...(await followCounts(target.id)) }
}

export async function unfollowUser(
  user: SocialUser,
  username: string
): Promise<{ isFollowing: boolean; followers: number; followingCount: number }> {
  const target = await userByUsername(username)
  if (!target) throw new SocialError('User not found.', 404)
  await sqlRun('delete from social_follows where follower_id = ? and followee_id = ?', [user.id, target.id])
  return { isFollowing: false, ...(await followCounts(target.id)) }
}
