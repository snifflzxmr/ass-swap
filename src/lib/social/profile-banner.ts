import { isSocialAdmin, type SocialUser } from './auth'
import { nowIso, sqlGet, sqlRun } from './db'
import { BANNER_WIDTHS, IMAGE_MAX_BYTES, USERNAME_RE, type BannerWidth } from './flags'
import { pickBannerWidth } from './banner-href'
import { SocialError } from './http'
import { deleteMediaBytes, getMediaBytes, putMediaBytes } from './media-store'
import { assertRealImage, stripAndValidate } from './media-strip'
import { userByUsername } from './accounts'
import sharp from 'sharp'

export type SocialBannerRow = {
  user_id: string
  content_type: string
  animated: number | boolean | string | null
  key_600: string
  key_1200: string
  key_1500: string
}

function keyFor(row: SocialBannerRow, width: BannerWidth): string {
  if (width === 600) return row.key_600
  if (width === 1200) return row.key_1200
  return row.key_1500
}

async function wideStill(bytes: Buffer, contentType: string, width: number): Promise<Buffer> {
  const height = Math.round(width / 3)
  const image = sharp(bytes, { failOn: 'truncated' }).rotate()
  const meta = await image.metadata()
  const srcW = meta.width ?? width
  const srcH = meta.height ?? height
  const targetRatio = 3
  let cropW = srcW
  let cropH = Math.round(srcW / targetRatio)
  if (cropH > srcH) {
    cropH = srcH
    cropW = Math.round(srcH * targetRatio)
  }
  const left = Math.max(0, Math.floor((srcW - cropW) / 2))
  const top = Math.max(0, Math.floor((srcH - cropH) / 2))
  const cropped = image.extract({ left, top, width: cropW, height: cropH }).resize(width, height)
  if (contentType === 'image/png') return cropped.png({ compressionLevel: 9 }).toBuffer()
  if (contentType === 'image/webp') return cropped.webp({ quality: 86 }).toBuffer()
  return cropped.jpeg({ quality: 86, mozjpeg: true }).toBuffer()
}

export async function saveBanner(user: SocialUser, bytes: Buffer): Promise<void> {
  if (bytes.length > IMAGE_MAX_BYTES) throw new SocialError('Banners must be 1 MB or smaller.', 413)
  const detected = await assertRealImage(bytes)
  const stripped = await stripAndValidate(bytes, detected)
  if (stripped.length > IMAGE_MAX_BYTES) throw new SocialError('Banners must be 1 MB or smaller.', 413)

  await purgeBannerForUser(user.id)

  const animated = detected.kind === 'gif'
  const storedType = animated ? 'image/gif' : detected.contentType === 'image/png' ? 'image/png' : detected.contentType === 'image/webp' ? 'image/webp' : 'image/jpeg'
  const keys: Record<BannerWidth, string> = { 600: '', 1200: '', 1500: '' }

  if (animated) {
    const original = stripped.length <= IMAGE_MAX_BYTES ? stripped : bytes
    if (original.length > IMAGE_MAX_BYTES) throw new SocialError('Banners must be 1 MB or smaller.', 413)
    const key = await putMediaBytes(`bn_${user.id}_gif`, original, 'image/gif')
    keys[600] = key
    keys[1200] = key
    keys[1500] = key
  } else {
    for (const width of BANNER_WIDTHS) {
      const resized = await wideStill(stripped, storedType, width)
      keys[width] = await putMediaBytes(`bn_${user.id}_${width}`, resized, storedType)
    }
  }

  await sqlRun(
    `insert into social_banners (user_id, content_type, animated, key_600, key_1200, key_1500)
     values (?, ?, ?, ?, ?, ?)`,
    [user.id, storedType, animated ? 1 : 0, keys[600], keys[1200], keys[1500]]
  )
  await sqlRun('update social_users set banner_updated_at = ? where id = ?', [nowIso(), user.id])
}

export async function purgeBannerForUser(userId: string): Promise<void> {
  const row = await sqlGet<SocialBannerRow>(
    'select user_id, content_type, animated, key_600, key_1200, key_1500 from social_banners where user_id = ?',
    [userId]
  )
  if (row) {
    const unique = new Set([row.key_600, row.key_1200, row.key_1500])
    for (const key of unique) await deleteMediaBytes(key)
    await sqlRun('delete from social_banners where user_id = ?', [userId])
  }
  await sqlRun('update social_users set banner_updated_at = null where id = ?', [userId])
}

export async function removeOwnBanner(user: SocialUser): Promise<void> {
  await purgeBannerForUser(user.id)
}

export async function adminRemoveBanner(admin: SocialUser, username: string): Promise<void> {
  if (!isSocialAdmin(admin)) throw new SocialError('Admin access required.', 403)
  const target = await userByUsername(username)
  if (!target) throw new SocialError('User not found.', 404)
  await purgeBannerForUser(target.id)
}

export async function loadBannerForServe(
  username: string,
  width: number
): Promise<{ bytes: Buffer; contentType: string } | null> {
  const name = username.trim().toLowerCase()
  if (!USERNAME_RE.test(name)) return null
  const user = await sqlGet<{ id: string; is_banned: number | boolean | string | null }>(
    'select id, is_banned from social_users where username = ?',
    [name]
  )
  if (!user || user.is_banned === 1 || user.is_banned === true || user.is_banned === '1') return null
  const row = await sqlGet<SocialBannerRow>(
    'select user_id, content_type, animated, key_600, key_1200, key_1500 from social_banners where user_id = ?',
    [user.id]
  )
  if (!row) return null
  const bytes = await getMediaBytes(keyFor(row, pickBannerWidth(width)))
  if (!bytes) return null
  return { bytes, contentType: row.content_type }
}
