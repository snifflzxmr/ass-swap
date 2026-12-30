import { isSocialAdmin, type SocialUser } from './auth'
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

export type SocialMediaItem = {
  id: string
  post_id: string
  user_id: string
  kind: 'image' | 'gif' | 'video'
  content_type: string
  byte_size: number
  sort_index: number
  storage_key: string
}

export type PublicMedia = {
  id: string
  kind: 'image' | 'gif' | 'video'
  contentType: string
  href: string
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
    await sqlRun(
      `insert into social_media (id, post_id, user_id, kind, content_type, byte_size, sort_index, storage_key)
       values (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, postId, userId, item.kind, item.contentType, item.bytes.length, index, storageKey]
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

export async function mediaForPosts(postIds: string[]): Promise<Map<string, PublicMedia[]>> {
  const map = new Map<string, PublicMedia[]>()
  if (postIds.length === 0) return map
  const placeholders = postIds.map(() => '?').join(',')
  const rows = await sqlAll<SocialMediaItem>(
    `select id, post_id, user_id, kind, content_type, byte_size, sort_index, storage_key
       from social_media where post_id in (${placeholders})
       order by sort_index asc, id asc`,
    postIds
  )
  for (const row of rows) {
    const list = map.get(row.post_id) ?? []
    list.push({ id: row.id, kind: row.kind, contentType: row.content_type, href: mediaHref(row.id) })
    map.set(row.post_id, list)
  }
  return map
}

export async function loadMediaForServe(id: string): Promise<{ item: SocialMediaItem; bytes: Buffer } | null> {
  if (!MEDIA_ID_RE.test(id)) return null
  const item = await sqlGet<SocialMediaItem>(
    `select m.id, m.post_id, m.user_id, m.kind, m.content_type, m.byte_size, m.sort_index, m.storage_key
       from social_media m
       join social_posts p on p.id = m.post_id
       join social_users u on u.id = m.user_id
      where m.id = ? and p.deleted_at is null and u.is_banned = 0`,
    [id]
  )
  if (!item) return null
  const bytes = await getMediaBytes(item.storage_key)
  if (!bytes) return null
  return { item, bytes }
}

export async function deleteMediaForPost(postId: string): Promise<void> {
  if (!POST_ID_RE.test(postId)) return
  const rows = await sqlAll<{ id: string; storage_key: string }>('select id, storage_key from social_media where post_id = ?', [postId])
  for (const row of rows) {
    await deleteMediaBytes(row.storage_key)
    await sqlRun('delete from social_media where id = ?', [row.id])
  }
}

export async function purgeMediaForUser(userId: string): Promise<void> {
  const rows = await sqlAll<{ id: string; storage_key: string }>('select id, storage_key from social_media where user_id = ?', [userId])
  for (const row of rows) {
    await deleteMediaBytes(row.storage_key)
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
