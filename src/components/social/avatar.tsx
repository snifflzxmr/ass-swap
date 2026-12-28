import { socialAvatarDataUri } from '@/lib/social/avatar'

export function SocialAvatar({ fingerprint, size = 48, alt = '' }: { fingerprint: string; size?: number; alt?: string }) {
  return (
    // Deterministic SVG from the fingerprint. Not a remote image.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={socialAvatarDataUri(fingerprint, size)}
      alt={alt}
      width={size}
      height={size}
      className="social-avatar"
      style={{ width: size, height: size }}
    />
  )
}
