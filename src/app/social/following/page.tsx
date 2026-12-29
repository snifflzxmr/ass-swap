import { SocialComposer } from '@/components/social/composer'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPostCard } from '@/components/social/post-card'
import { SocialLiveRoot } from '@/components/social/live'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { followingTimeline } from '@/lib/social/service'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/following', true)
}

export default async function FollowingPage({
  searchParams
}: {
  searchParams: Promise<{ page?: string; error?: string }>
}) {
  const user = await requireSocialUser('/social/following')
  const params = await searchParams
  const page = Number(params.page ?? '1')
  const timeline = await followingTimeline(user, page)
  const path = await socialHref('/social/following')

  return (
    <SocialLiveRoot feed="following" newestAt={timeline.posts[0]?.created_at}>
      <SocialErrorBanner error={params.error} />
      <SocialComposer next={path} />
      <div className="social-feed">
        {timeline.posts.length === 0 ? <p className="social-muted">Follow people to fill this timeline.</p> : null}
        {timeline.posts.map(post => (
          <SocialPostCard key={post.id} post={post} viewer={user} next={path} />
        ))}
      </div>
      <SocialPager path={path} page={timeline.page} hasMore={timeline.hasMore} />
    </SocialLiveRoot>
  )
}
