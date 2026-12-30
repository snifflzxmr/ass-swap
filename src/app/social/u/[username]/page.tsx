import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { SocialReportForm } from '@/components/social/report-form'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialAvatar } from '@/components/social/avatar'
import { SocialBanner } from '@/components/social/banner'
import { SocialFollowForm, SocialProfileCounts } from '@/components/social/action-forms'
import { SocialLiveRoot } from '@/components/social/live'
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
import { listUserLists } from '@/lib/social/lists'
import { renderSocialHtml } from '@/lib/social/render'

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
      <SocialLiveRoot profileUser={profile.user.username}>
      <SocialErrorBanner error={query.error} />
      <section className="social-profile social-profile-bannered">
        <SocialBanner username={profile.user.username} bannerUpdatedAt={profile.user.banner_updated_at} />
        <div className="social-profile-main">
        <SocialAvatar
          fingerprint={profile.user.pgp_fingerprint}
          username={profile.user.username}
          avatarUpdatedAt={profile.user.avatar_updated_at}
          size={88}
        />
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
            <p className="social-card-body" dangerouslySetInnerHTML={{ __html: await renderSocialHtml(profile.user.bio) }} />
          ) : (
            <p>No bio yet.</p>
          )}
          <SocialProfileCounts username={profile.user.username} followers={profile.followers} following={profile.following} />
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
            <SocialFollowForm
              username={profile.user.username}
              following={profile.isFollowing}
              next={path}
              previewName={previewName}
            />
          ) : null}
          {viewer && viewer.id !== profile.user.id
            ? (await listUserLists(viewer)).map(list => (
                <form key={list.id} action={`/api/social/lists/${list.id}/add`} method="post">
                  <HiddenPreview previewName={previewName} />
                  <input type="hidden" name="next" value={path} />
                  <input type="hidden" name="username" value={profile.user.username} />
                  <button type="submit">Add to {list.name}</button>
                </form>
              ))
            : null}
          {viewer ? (
            <SocialReportForm previewName={previewName} targetType="profile" targetId={profile.user.username} next={path} />
          ) : null}
        </div>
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
      </SocialLiveRoot>
    </>
  )
}
