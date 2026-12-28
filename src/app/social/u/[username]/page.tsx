import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialAvatar } from '@/components/social/avatar'
import { SocialAdminBadge } from '@/components/social/admin-badge'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPostCard } from '@/components/social/post-card'
import { currentUser, isSocialAdmin } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import { socialShareMetadata } from '@/lib/social/metadata'
import { profilePosts } from '@/lib/social/service'
import { clip } from '@/lib/social/text'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params
  return socialShareMetadata({
    title: `@${username} · Leprechaun Social`,
    description: clip(`PGP profile for ${username} on Leprechaun Social.`, 200),
    path: `/social/u/${encodeURIComponent(username)}`
  })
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
  const viewer = await currentUser()
  const profile = await profilePosts(decodeURIComponent(username), viewer, Number(query.page ?? '1'))
  if (!profile) notFound()
  const previewName = (await headers()).get('x-preview-subdomain')
  const path = await socialHref(`/social/u/${profile.user.username}`)
  const joined = profile.user.created_at.slice(0, 10)

  return (
    <>
      <SocialErrorBanner error={query.error} />
      <section className="social-profile">
        <SocialAvatar fingerprint={profile.user.pgp_fingerprint} size={88} />
        <div className="min-w-0">
          <div className="social-card-meta">
            <h2>@{profile.user.username}</h2>
            {isSocialAdmin(profile.user) ? <SocialAdminBadge size="md" /> : null}
          </div>
          <p className="social-fingerprint">
            PGP fingerprint
            <code>{profile.user.pgp_fingerprint}</code>
          </p>
          <p className="social-muted">Joined {joined}</p>
          <p>{profile.user.bio || 'No bio yet.'}</p>
          <p className="social-muted">
            {profile.followers} followers · {profile.following} following
          </p>
          {viewer && viewer.id !== profile.user.id ? (
            <form action={profile.isFollowing ? '/api/social/unfollow' : '/api/social/follow'} method="post" className="social-inline-form">
              <HiddenPreview previewName={previewName} />
              <input type="hidden" name="username" value={profile.user.username} />
              <input type="hidden" name="next" value={path} />
              <button type="submit">{profile.isFollowing ? 'Unfollow' : 'Follow'}</button>
            </form>
          ) : null}
          {viewer ? (
            <details className="social-report">
              <summary>Report profile</summary>
              <form action="/api/social/report" method="post" className="social-report-form">
                <HiddenPreview previewName={previewName} />
                <input type="hidden" name="targetType" value="profile" />
                <input type="hidden" name="targetId" value={profile.user.username} />
                <input type="hidden" name="next" value={path} />
                <label>
                  Why
                  <input name="reason" required maxLength={400} />
                </label>
                <button type="submit">Send report</button>
              </form>
            </details>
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
