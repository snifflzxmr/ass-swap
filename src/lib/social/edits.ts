import { isBanned, type SocialUser } from './auth'
import { newId, nowIso, sqlAll, sqlGet, sqlRun } from './db'
import { EDIT_WINDOW_MS, POST_ID_RE, POST_MAX } from './flags'
import { SocialError, boundedText, looksLikeSeed } from './http'
import { verifySignedPost } from './pgp'
import { getPost } from './service'

export type PostEdit = {
  id: string
  post_id: string
  body: string
  signed_body: string | null
  signature_verified: number | boolean | string | null
  created_at: string
}

export function withinEditWindow(createdAt: string, now = Date.now()): boolean {
  const created = Date.parse(createdAt)
  if (!Number.isFinite(created)) return false
  return now - created <= EDIT_WINDOW_MS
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

export async function editPost(
  user: SocialUser,
  postId: string,
  input: { body?: string; signedBody?: string }
): Promise<void> {
  if (isBanned(user)) throw new SocialError('This account is banned and cannot post.', 403)
  if (!POST_ID_RE.test(postId)) throw new SocialError('Post not found.', 404)
  const post = await getPost(postId)
  if (!post || post.deleted_at) throw new SocialError('Post not found.', 404)
  if (post.user_id !== user.id) throw new SocialError('You cannot edit that post.', 403)
  if (!withinEditWindow(post.created_at)) throw new SocialError('Posts can be edited for 15 minutes.', 403)

  const media = await sqlGet<{ n: number }>('select count(*) as n from social_media where post_id = ?', [postId])
  const hasMedia = Number(media?.n ?? 0) > 0
  const signed = String(input.signedBody ?? '').trim()
  let body: string
  let signedBody: string | null = null
  let verified = false
  if (signed) {
    const clear = await verifySignedPost(user.pgp_public_key, signed)
    body = cleanBody(clear, hasMedia)
    signedBody = signed
    verified = true
  } else {
    body = cleanBody(String(input.body ?? ''), hasMedia)
  }
  if (body === post.body && signedBody === post.signed_body) return

  await sqlRun(
    `insert into social_post_edits (id, post_id, user_id, body, signed_body, signature_verified, created_at)
     values (?, ?, ?, ?, ?, ?, ?)`,
    [newId('edt'), post.id, user.id, post.body, post.signed_body, post.signature_verified ? 1 : 0, nowIso()]
  )
  await sqlRun(
    `update social_posts
        set body = ?, signed_body = ?, signature_verified = ?, edited_at = ?
      where id = ?`,
    [body, signedBody, verified ? 1 : 0, nowIso(), post.id]
  )
  const { indexPostTags } = await import('./search')
  await indexPostTags(post.id, body, post.created_at)
  const previousMentions = new Set((await import('./mentions')).extractMentions(post.body))
  const { notifyPostAudience } = await import('./notifications')
  const nextMentions = (await import('./mentions')).extractMentions(body).filter(name => !previousMentions.has(name))
  if (nextMentions.length) {
    await notifyPostAudience(user, { body: nextMentions.map(name => `@${name}`).join(' '), postId: post.id })
  }
}

export async function postHistory(postId: string): Promise<{ current: NonNullable<Awaited<ReturnType<typeof getPost>>>; versions: PostEdit[] } | null> {
  const post = await getPost(postId)
  if (!post || post.deleted_at || isBanned({ is_banned: post.author_banned })) return null
  const versions = await sqlAll<PostEdit>(
    `select id, post_id, body, signed_body, signature_verified, created_at
       from social_post_edits
      where post_id = ?
      order by created_at asc`,
    [post.id]
  )
  return { current: post, versions }
}

export async function deleteEditsForPost(postId: string): Promise<void> {
  await sqlRun('delete from social_post_edits where post_id = ?', [postId])
}

export async function purgeEditsForUser(userId: string): Promise<void> {
  await sqlRun('delete from social_post_edits where user_id = ? or post_id in (select id from social_posts where user_id = ?)', [
    userId,
    userId
  ])
}
