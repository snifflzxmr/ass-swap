import { isSocialAdmin, type SocialUser } from './auth'
import { postVisibility, viewerCanReadPostBody, viewerCanSeePost } from './access'
import { newId, sqlAll, sqlGet, sqlRun } from './db'
import {
  IMAGE_MAX_BYTES,
  MEDIA_ID_RE,
  MEDIA_MAX_COUNT,
  POST_ID_RE,
  VIDEO_MAX_BYTES
} from './flags'
import { SocialError } from './http'
import { detectMedia } from './media-detect'
import { deleteMediaBytes, getMediaBytes, putMediaBytes } from './media-store'
import { assertRealImage, stripAndValidate } from './media-strip'
import { blurredPreview, previewHref } from './preview'

export type SocialMediaItem = {
  id: string
  post_id: string
  user_id: string
  kind: 'image' | 'gif' | 'video'
  content_type: string
  byte_size: number
  sort_index: number
  storage_key: string
  preview_key?: string | null
}

export type PublicMedia = {
  id: string
  kind: 'image' | 'gif' | 'video'
  contentType: string
  href: string
  preview?: boolean
}

export function mediaHref(id: string): string {
  return `/api/social/media/${id}`
}

export function assertUploadSize(kind: 'image' | 'gif' | 'video', size: number) {
  if (kind === 'video') {
    if (size > VIDEO_MAX_BYTES) throw new SocialError('Videos must be 10 MB or smaller.', 413)
    return
  }
  if (size > IMAGE_MAX_BYTES) throw new SocialError('Images and GIFs must be 1 MB or smaller.', 413)
}

export async function prepareUploads(files: File[]): Promise<Array<{ detected: NonNullable<ReturnType<typeof detectMedia>>; bytes: Buffer }>> {
  if (files.length > MEDIA_MAX_COUNT) throw new SocialError('A post can have at most 4 attachments.', 400)
  const prepared = []
  for (const file of files) {
    const original = Buffer.from(await file.arrayBuffer())
    const detected = detectMedia(original)
    if (!detected) throw new SocialError("That file isn't a valid image.", 400)
    assertUploadSize(detected.kind, original.length)
    if (detected.kind !== 'video') await assertRealImage(original)
    const bytes = await stripAndValidate(original, detected)
    prepared.push({ detected, bytes })
  }
  return prepared
}

async function storePrepared(
  postId: string,
  userId: string,
  items: Array<{ kind: 'image' | 'gif' | 'video'; contentType: string; bytes: Buffer }>
) {
  for (const [index, item] of items.entries()) {
    const id = newId('med')
    const storageKey = await putMediaBytes(id, item.bytes, item.contentType)
    const preview = await blurredPreview(item.bytes)
    const previewKey = await putMediaBytes(`${id}p`, preview, 'image/jpeg')
    await sqlRun(
      `insert into social_media (id, post_id, user_id, kind, content_type, byte_size, sort_index, storage_key, preview_key)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, postId, userId, item.kind, item.contentType, item.bytes.length, index, storageKey, previewKey]
    )
  }
}

export async function attachMedia(postId: string, userId: string, files: File[]): Promise<void> {
  const prepared = await prepareUploads(files)
  await storePrepared(
    postId,
    userId,
    prepared.map(item => ({ kind: item.detected.kind, contentType: item.detected.contentType, bytes: item.bytes }))
  )
}

export async function attachReadyUploads(postId: string, user: SocialUser, uploadIds: string[]): Promise<void> {
  if (uploadIds.length > MEDIA_MAX_COUNT) throw new SocialError('A post can have at most 4 attachments.', 400)
  const { takeReadyUpload } = await import('./uploads')
  const items = []
  for (const uploadId of uploadIds) {
    const taken = await takeReadyUpload(user, uploadId)
    items.push({ kind: taken.kind, contentType: taken.contentType, bytes: taken.bytes })
  }
  await storePrepared(postId, user.id, items)
}

type MediaPost = {
  id: string
  user_id: string
  visibility: string | null
  ppv_with_sub: number | boolean | string | null
  hidden_review: number | boolean | string | null
}

export async function mediaForPosts(
  postIds: string[],
  access?: Map<string, { locked: boolean }>
): Promise<Map<string, PublicMedia[]>> {
  const map = new Map<string, PublicMedia[]>()
  if (postIds.length === 0) return map
  const placeholders = postIds.map(() => '?').join(',')
  const rows = await sqlAll<SocialMediaItem>(
    `select id, post_id, user_id, kind, content_type, byte_size, sort_index, storage_key, preview_key
       from social_media where post_id in (${placeholders})
       order by sort_index asc, id asc`,
    postIds
  )
  for (const row of rows) {
    const list = map.get(row.post_id) ?? []
    const locked = access?.get(row.post_id)?.locked === true
    list.push({
      id: row.id,
      kind: row.kind,
      contentType: locked ? 'image/jpeg' : row.content_type,
      href: locked ? previewHref(row.id) : mediaHref(row.id),
      preview: locked
    })
    map.set(row.post_id, list)
  }
  return map
}

async function mediaPost(id: string): Promise<(SocialMediaItem & MediaPost) | null> {
  if (!MEDIA_ID_RE.test(id)) return null
  return (
    (await sqlGet<SocialMediaItem & MediaPost>(
      `select m.id, m.post_id, m.user_id, m.kind, m.content_type, m.byte_size, m.sort_index, m.storage_key, m.preview_key,
              p.visibility, p.ppv_with_sub, p.hidden_review, p.user_id as user_id
         from social_media m
         join social_posts p on p.id = m.post_id
         join social_users u on u.id = m.user_id
        where m.id = ? and p.deleted_at is null and u.is_banned = 0`,
      [id]
    )) ?? null
  )
}

export async function loadMediaForServe(
  id: string,
  viewer: SocialUser | null
): Promise<{ item: SocialMediaItem; bytes: Buffer } | { denied: 403 | 404 } | null> {
  const item = await mediaPost(id)
  if (!item) return null
  const post = { id: item.post_id, user_id: item.user_id, visibility: item.visibility, ppv_with_sub: item.ppv_with_sub, hidden_review: item.hidden_review }
  if (!(await viewerCanSeePost(viewer, post))) return { denied: 404 }
  if (!(await viewerCanReadPostBody(viewer, post))) return { denied: 403 }
  const bytes = await getMediaBytes(item.storage_key)
  if (!bytes) return null
  return { item, bytes }
}

export async function loadPreviewForServe(
  id: string,
  viewer: SocialUser | null
): Promise<{ bytes: Buffer; contentType: string } | { denied: 404 } | null> {
  const item = await mediaPost(id)
  if (!item) return null
  const post = { id: item.post_id, user_id: item.user_id, visibility: item.visibility, ppv_with_sub: item.ppv_with_sub, hidden_review: item.hidden_review }
  if (!(await viewerCanSeePost(viewer, post))) return { denied: 404 }
  if (postVisibility(item.visibility) === 'secret' && !(await viewerCanReadPostBody(viewer, post))) return { denied: 404 }
  let key = item.preview_key
  if (!key) {
    const original = await getMediaBytes(item.storage_key)
    if (!original) return null
    const preview = await blurredPreview(original)
    key = await putMediaBytes(`${item.id}p`, preview, 'image/jpeg')
    await sqlRun('update social_media set preview_key = ? where id = ?', [key, item.id])
  }
  const bytes = await getMediaBytes(key)
  if (!bytes) return null
  return { bytes, contentType: 'image/jpeg' }
}

export async function deleteMediaForPost(postId: string): Promise<void> {
  if (!POST_ID_RE.test(postId)) return
  const rows = await sqlAll<{ id: string; storage_key: string; preview_key: string | null }>(
    'select id, storage_key, preview_key from social_media where post_id = ?',
    [postId]
  )
  for (const row of rows) {
    await deleteMediaBytes(row.storage_key)
    if (row.preview_key) await deleteMediaBytes(row.preview_key)
    await sqlRun('delete from social_media where id = ?', [row.id])
  }
}

export async function purgeMediaForUser(userId: string): Promise<void> {
  const rows = await sqlAll<{ id: string; storage_key: string; preview_key: string | null }>(
    'select id, storage_key, preview_key from social_media where user_id = ?',
    [userId]
  )
  for (const row of rows) {
    await deleteMediaBytes(row.storage_key)
    if (row.preview_key) await deleteMediaBytes(row.preview_key)
    await sqlRun('delete from social_media where id = ?', [row.id])
  }
  const { purgeAvatarForUser } = await import('./profile-avatar')
  await purgeAvatarForUser(userId)
  const { purgeBannerForUser } = await import('./profile-banner')
  await purgeBannerForUser(userId)
}

export async function adminPurgeUserMedia(admin: SocialUser, username: string): Promise<void> {
  if (!isSocialAdmin(admin)) throw new SocialError('Admin access required.', 403)
  const user = await sqlGet<{ id: string }>('select id from social_users where username = ?', [username.trim().toLowerCase()])
  if (!user) throw new SocialError('User not found.', 404)
  await purgeMediaForUser(user.id)
}
