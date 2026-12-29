import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialReportForm } from '@/components/social/report-form'
import { SocialAvatar } from '@/components/social/avatar'
import { SocialAdminBadge } from '@/components/social/admin-badge'
import { SocialPaidBadge } from '@/components/social/paid-badge'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPostCard } from '@/components/social/post-card'
import { hasPaidBadge, isSocialAdmin } from '@/lib/social/auth'
import { normalizeBazaarShopUrl } from '@/lib/social/bazaar-shop'
import { CannabisLeaf } from '@/components/cannabis-leaf'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { profilePosts } from '@/lib/social/service'
import { renderPostHtml } from '@/lib/social/text'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  return socialGenericMetadata('/social', true)
}

export default async function ProfilePage({
  params,
  searchParams
}: {
  params: Promise<{ username: string }>
  searchParams: Promise<{ page?: string; error?: string }>
}) {
  const { username } = await params
  const query = await searchParams
  const viewer = await requireSocialUser(`/social/u/${decodeURIComponent(username)}`)
  const profile = await profilePosts(decodeURIComponent(username), viewer, Number(query.page ?? '1'))
  if (!profile) notFound()
  const previewName = (await headers()).get('x-preview-subdomain')
  const path = await socialHref(`/social/u/${profile.user.username}`)
  const joined = profile.user.created_at.slice(0, 10)
  const shopUrl = profile.user.bazaar_shop_url ? normalizeBazaarShopUrl(profile.user.bazaar_shop_url) : ''

  return (
    <>
      <SocialErrorBanner error={query.error} />
      <section className="social-profile">
        <SocialAvatar fingerprint={profile.user.pgp_fingerprint} size={88} />
        <div className="min-w-0">
          <div className="social-card-meta">
            <h2>@{profile.user.username}</h2>
            {hasPaidBadge(profile.user) ? <SocialPaidBadge place="profile" /> : null}
            {isSocialAdmin(profile.user) ? <SocialAdminBadge size="md" /> : null}
          </div>
          <p className="social-fingerprint">
            PGP fingerprint
            <code>{profile.user.pgp_fingerprint}</code>
          </p>
          <p className="social-muted">Joined {joined}</p>
          {profile.user.bio ? (
            <p className="social-card-body" dangerouslySetInnerHTML={{ __html: renderPostHtml(profile.user.bio) }} />
          ) : (
            <p>No bio yet.</p>
          )}
          <p className="social-muted">
            {profile.followers} followers · {profile.following} following
          </p>
          {shopUrl ? (
            <p>
              <a className="social-shop-link" href={shopUrl} rel="noopener noreferrer nofollow">
                <CannabisLeaf className="social-shop-icon" />
                My Bazaar shop
              </a>
            </p>
          ) : null}
          {viewer && viewer.id === profile.user.id && !hasPaidBadge(profile.user) ? (
            <p>
              <a href={await socialHref('/social/verified')}>Get verified</a>
            </p>
          ) : null}
          {viewer && viewer.id !== profile.user.id ? (
            <form action={profile.isFollowing ? '/api/social/unfollow' : '/api/social/follow'} method="post" className="social-inline-form">
              <HiddenPreview previewName={previewName} />
              <input type="hidden" name="username" value={profile.user.username} />
              <input type="hidden" name="next" value={path} />
              <button type="submit">{profile.isFollowing ? 'Unfollow' : 'Follow'}</button>
            </form>
          ) : null}
          {viewer ? (
            <SocialReportForm previewName={previewName} targetType="profile" targetId={profile.user.username} next={path} />
          ) : null}
        </div>
      </section>
      <label className="social-block">
        Public key
        <textarea readOnly rows={8} className="font-mono text-xs" value={profile.user.pgp_public_key} />
      </label>
      <div className="social-feed">
        {profile.posts.map(post => (
          <SocialPostCard key={post.id} post={post} viewer={viewer} next={path} />
        ))}
      </div>
      <SocialPager path={path} page={profile.page} hasMore={profile.hasMore} />
    </>
  )
}
