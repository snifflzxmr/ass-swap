import { AVATAR_SIZES, type AvatarSize } from './flags'

export function pickAvatarSize(size: number): AvatarSize {
  const wanted = Number.isFinite(size) ? size : 96
  for (const candidate of AVATAR_SIZES) {
    if (wanted <= candidate) return candidate
  }
  return 400
}

export function avatarHref(username: string, size: number, updatedAt?: string | null): string {
  const picked = pickAvatarSize(size)
  const stamp = updatedAt ? `&v=${encodeURIComponent(updatedAt)}` : ''
  return `/api/social/avatar/${encodeURIComponent(username)}?s=${picked}${stamp}`
}
