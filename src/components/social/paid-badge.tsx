type BadgePlace = 'inline' | 'profile' | 'large'

const BADGES: Record<BadgePlace, { className: string; display: number; webp: string; png: string; fallback: string }> = {
  inline: {
    className: 'social-paid-badge',
    display: 22,
    webp: '/social/verified-badge-24.webp 1x, /social/verified-badge-44.webp 2x, /social/verified-badge-66.webp 3x',
    png: '/social/verified-badge-24.png 1x, /social/verified-badge-44.png 2x, /social/verified-badge-66.png 3x',
    fallback: '/social/verified-badge-24.png'
  },
  profile: {
    className: 'social-paid-badge social-paid-badge-profile',
    display: 32,
    webp: '/social/verified-badge-32.webp 1x, /social/verified-badge-66.webp 2x, /social/verified-badge-96.webp 3x',
    png: '/social/verified-badge-32.png 1x, /social/verified-badge-66.png 2x, /social/verified-badge-96.png 3x',
    fallback: '/social/verified-badge-32.png'
  },
  large: {
    className: 'social-paid-badge social-paid-badge-lg',
    display: 160,
    webp: '/social/verified-badge-256.webp 1x, /social/verified-badge-512.webp 2x',
    png: '/social/verified-badge-256.png 1x, /social/verified-badge-512.png 2x',
    fallback: '/social/verified-badge-256.png'
  }
}

export function SocialPaidBadge({ place = 'inline' }: { place?: BadgePlace }) {
  const badge = BADGES[place]
  return (
    <picture className={badge.className}>
      <source type="image/webp" srcSet={badge.webp} />
      <img
        src={badge.fallback}
        srcSet={badge.png}
        alt="Verified"
        title="Verified: paid with Monero"
        width={badge.display}
        height={badge.display}
      />
    </picture>
  )
}
