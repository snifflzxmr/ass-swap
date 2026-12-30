import { bannerHref } from '@/lib/social/banner-href'

export function SocialBanner({
  username,
  bannerUpdatedAt
}: {
  username: string
  bannerUpdatedAt?: string | null
}) {
  if (!bannerUpdatedAt) {
    return <div className="social-profile-banner social-profile-banner-default" aria-hidden="true" />
  }
  return (
    // Served through the gated banner route.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="social-profile-banner"
      src={bannerHref(username, 1200, bannerUpdatedAt)}
      alt=""
      width={1200}
      height={400}
    />
  )
}
