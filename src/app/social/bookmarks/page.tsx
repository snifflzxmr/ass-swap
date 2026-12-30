import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPostCard } from '@/components/social/post-card'
import { bookmarkTimeline } from '@/lib/social/bookmarks'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/bookmarks', true)
}

export default async function BookmarksPage({
  searchParams
}: {
  searchParams: Promise<{ page?: string; error?: string }>
}) {
  const user = await requireSocialUser('/social/bookmarks')
  const params = await searchParams
  const feed = await bookmarkTimeline(user, Number(params.page ?? '1'))
  const path = await socialHref('/social/bookmarks')
  return (
    <>
      <SocialErrorBanner error={params.error} />
      <div className="social-panel">
        <h2>Bookmarks</h2>
        <p className="social-muted">Only you can see these saved posts.</p>
      </div>
      <div className="social-feed">
        {feed.posts.length === 0 ? <p className="social-muted">No bookmarks yet.</p> : null}
        {feed.posts.map(post => (
          <SocialPostCard key={post.id} post={post} viewer={user} next={path} />
        ))}
      </div>
      <SocialPager path={path} page={feed.page} hasMore={feed.hasMore} />
    </>
  )
}
