export function SocialPaidBadge({ size = 18 }: { size?: number }) {
  const large = size >= 48
  const display = large ? size : 18
  const webp = large
    ? '/social/verified-badge-256.webp 1x, /social/verified-badge-512.webp 2x'
    : '/social/verified-badge-32.webp 1x, /social/verified-badge-48.webp 2x, /social/verified-badge-64.webp 3x'
  const png = large
    ? '/social/verified-badge-256.png 1x, /social/verified-badge-512.png 2x'
    : '/social/verified-badge-32.png 1x, /social/verified-badge-48.png 2x, /social/verified-badge-64.png 3x'
  const fallback = large ? '/social/verified-badge-256.png' : '/social/verified-badge-32.png'

  return (
    <picture className={large ? 'social-paid-badge social-paid-badge-lg' : 'social-paid-badge'}>
      <source type="image/webp" srcSet={webp} />
      <img
        src={fallback}
        srcSet={png}
        alt="Verified"
        title="Verified: paid with Monero"
        width={display}
        height={display}
      />
    </picture>
  )
}
