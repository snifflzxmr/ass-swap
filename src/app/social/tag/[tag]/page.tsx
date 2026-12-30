import { notFound } from 'next/navigation'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPostCard } from '@/components/social/post-card'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { postsForTag } from '@/lib/social/search'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/tag', true)
}

export default async function TagPage({
  params,
  searchParams
}: {
  params: Promise<{ tag: string }>
  searchParams: Promise<{ page?: string; error?: string }>
}) {
  const { tag: raw } = await params
  const query = await searchParams
  const decoded = decodeURIComponent(raw)
  const viewer = await requireSocialUser(`/social/tag/${decoded}`)
  const feed = await postsForTag(viewer, decoded, Number(query.page ?? '1'))
  if (!feed) notFound()
  const path = await socialHref(`/social/tag/${feed.tag}`)

  return (
    <>
      <SocialErrorBanner error={query.error} />
      <div className="social-panel">
        <h2>#{feed.tag}</h2>
        <p className="social-muted">Posts tagged #{feed.tag}.</p>
      </div>
      <div className="social-feed">
        {feed.posts.length === 0 ? <p className="social-muted">No posts with this tag yet.</p> : null}
        {feed.posts.map(post => (
          <SocialPostCard key={post.id} post={post} viewer={viewer} next={path} />
        ))}
      </div>
      <SocialPager path={path} page={feed.page} hasMore={feed.hasMore} />
    </>
  )
}
