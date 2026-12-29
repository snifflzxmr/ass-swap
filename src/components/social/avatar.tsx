import { socialAvatarDataUri } from '@/lib/social/avatar'
import { avatarHref } from '@/lib/social/avatar-href'

export function SocialAvatar({
  fingerprint,
  username,
  avatarUpdatedAt,
  size = 48,
  alt = ''
}: {
  fingerprint: string
  username?: string
  avatarUpdatedAt?: string | null
  size?: number
  alt?: string
}) {
  const custom = Boolean(username && avatarUpdatedAt)
  const src = custom ? avatarHref(username!, size, avatarUpdatedAt) : socialAvatarDataUri(fingerprint, size)
  return (
    // Custom pictures are served through the gated media route. The leaf is a data URI.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className="social-avatar"
      style={{ width: size, height: size }}
    />
  )
}
