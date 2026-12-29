import { isSocialAdmin, type SocialUser } from './auth'
import { nowIso, sqlGet, sqlRun } from './db'
import { AVATAR_SIZES, IMAGE_MAX_BYTES, USERNAME_RE, type AvatarSize } from './flags'
import { pickAvatarSize } from './avatar-href'
import { SocialError } from './http'
import { detectMedia } from './media-detect'
import { deleteMediaBytes, getMediaBytes, putMediaBytes } from './media-store'
import { stripAndValidate } from './media-strip'
import { userByUsername } from './accounts'
import sharp from 'sharp'

export type SocialAvatarRow = {
  user_id: string
  content_type: string
  animated: number | boolean | string | null
  key_48: string
  key_96: string
  key_256: string
  key_400: string
}

function keyFor(row: SocialAvatarRow, size: AvatarSize): string {
  if (size === 48) return row.key_48
  if (size === 96) return row.key_96
  if (size === 256) return row.key_256
  return row.key_400
}

async function squareStill(bytes: Buffer, contentType: string, size: number): Promise<Buffer> {
  const image = sharp(bytes, { failOn: 'truncated' }).rotate()
  const meta = await image.metadata()
  const width = meta.width ?? size
  const height = meta.height ?? size
  const edge = Math.min(width, height)
  const left = Math.max(0, Math.floor((width - edge) / 2))
  const top = Math.max(0, Math.floor((height - edge) / 2))
  const cropped = image.extract({ left, top, width: edge, height: edge }).resize(size, size)
  if (contentType === 'image/png') return cropped.png({ compressionLevel: 9 }).toBuffer()
  if (contentType === 'image/webp') return cropped.webp({ quality: 86 }).toBuffer()
  return cropped.jpeg({ quality: 86, mozjpeg: true }).toBuffer()
}

export async function saveAvatar(user: SocialUser, bytes: Buffer): Promise<void> {
  if (bytes.length > IMAGE_MAX_BYTES) throw new SocialError('Profile pictures must be 1 MB or smaller.', 413)
  const detected = detectMedia(bytes)
  if (!detected || detected.kind === 'video') {
    throw new SocialError('Profile pictures must be JPEG, PNG, WebP, or GIF.', 400)
  }
  const stripped = await stripAndValidate(bytes, detected)
  if (stripped.length > IMAGE_MAX_BYTES) throw new SocialError('Profile pictures must be 1 MB or smaller.', 413)

  await purgeAvatarForUser(user.id)

  const animated = detected.kind === 'gif'
  const storedType = animated ? 'image/gif' : detected.contentType === 'image/png' ? 'image/png' : detected.contentType === 'image/webp' ? 'image/webp' : 'image/jpeg'
  const keys: Record<AvatarSize, string> = { 48: '', 96: '', 256: '', 400: '' }

  if (animated) {
    const original = stripped.length <= IMAGE_MAX_BYTES ? stripped : bytes
    if (original.length > IMAGE_MAX_BYTES) throw new SocialError('Profile pictures must be 1 MB or smaller.', 413)
    const key = await putMediaBytes(`av_${user.id}_gif`, original, 'image/gif')
    keys[48] = key
    keys[96] = key
    keys[256] = key
    keys[400] = key
  } else {
    for (const size of AVATAR_SIZES) {
      const resized = await squareStill(stripped, storedType, size)
      keys[size] = await putMediaBytes(`av_${user.id}_${size}`, resized, storedType)
    }
  }

  await sqlRun(
    `insert into social_avatars (user_id, content_type, animated, key_48, key_96, key_256, key_400)
     values (?, ?, ?, ?, ?, ?, ?)`,
    [user.id, storedType, animated ? 1 : 0, keys[48], keys[96], keys[256], keys[400]]
  )
  await sqlRun('update social_users set avatar_updated_at = ? where id = ?', [nowIso(), user.id])
}

export async function purgeAvatarForUser(userId: string): Promise<void> {
  const row = await sqlGet<SocialAvatarRow>(
    'select user_id, content_type, animated, key_48, key_96, key_256, key_400 from social_avatars where user_id = ?',
    [userId]
  )
  if (row) {
    const unique = new Set([row.key_48, row.key_96, row.key_256, row.key_400])
    for (const key of unique) await deleteMediaBytes(key)
    await sqlRun('delete from social_avatars where user_id = ?', [userId])
  }
  await sqlRun('update social_users set avatar_updated_at = null where id = ?', [userId])
}

export async function removeOwnAvatar(user: SocialUser): Promise<void> {
  await purgeAvatarForUser(user.id)
}

export async function adminRemoveAvatar(admin: SocialUser, username: string): Promise<void> {
  if (!isSocialAdmin(admin)) throw new SocialError('Admin access required.', 403)
  const target = await userByUsername(username)
  if (!target) throw new SocialError('User not found.', 404)
  await purgeAvatarForUser(target.id)
}

export async function loadAvatarForServe(
  username: string,
  size: number
): Promise<{ bytes: Buffer; contentType: string } | null> {
  const name = username.trim().toLowerCase()
  if (!USERNAME_RE.test(name)) return null
  const user = await sqlGet<{ id: string; is_banned: number | boolean | string | null }>(
    'select id, is_banned from social_users where username = ?',
    [name]
  )
  if (!user || user.is_banned === 1 || user.is_banned === true || user.is_banned === '1') return null
  const row = await sqlGet<SocialAvatarRow>(
    'select user_id, content_type, animated, key_48, key_96, key_256, key_400 from social_avatars where user_id = ?',
    [user.id]
  )
  if (!row) return null
  const bytes = await getMediaBytes(keyFor(row, pickAvatarSize(size)))
  if (!bytes) return null
  return { bytes, contentType: row.content_type }
}
