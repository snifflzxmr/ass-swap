import { redirect } from 'next/navigation'
import { SocialComposer } from '@/components/social/composer'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPostCard } from '@/components/social/post-card'
import { currentUser } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import { followingTimeline } from '@/lib/social/service'

export const dynamic = 'force-dynamic'

export default async function FollowingPage({
  searchParams
}: {
  searchParams: Promise<{ page?: string; error?: string }>
}) {
  const user = await currentUser()
  if (!user) redirect(await socialHref('/social/login'))
  const params = await searchParams
  const page = Number(params.page ?? '1')
  const timeline = await followingTimeline(user, page)
  const path = await socialHref('/social/following')

  return (
    <>
      <SocialErrorBanner error={params.error} />
      <SocialComposer next={path} />
      <div className="social-feed">
        {timeline.posts.length === 0 ? <p className="social-muted">Follow people to fill this timeline.</p> : null}
        {timeline.posts.map(post => (
          <SocialPostCard key={post.id} post={post} viewer={user} next={path} />
        ))}
      </div>
      <SocialPager path={path} page={timeline.page} hasMore={timeline.hasMore} />
    </>
  )
}
