import { SocialComposer } from '@/components/social/composer'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPostCard } from '@/components/social/post-card'
import { currentUser } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import { socialShareMetadata } from '@/lib/social/metadata'
import { globalTimeline } from '@/lib/social/service'

export const dynamic = 'force-dynamic'

export const metadata = socialShareMetadata({
  title: 'Leprechaun Social — PGP-only private social network',
  description: 'A privacy-first social network. Register with a username and a PGP key. No email, no password, no phone, no uploads.',
  path: '/social'
})

export default async function SocialHomePage({
  searchParams
}: {
  searchParams: Promise<{ page?: string; error?: string }>
}) {
  const params = await searchParams
  const user = await currentUser()
  const page = Number(params.page ?? '1')
  const timeline = await globalTimeline(user, page)
  const home = await socialHref('/social')
  const register = await socialHref('/social/register')
  const login = await socialHref('/social/login')

  return (
    <>
      <SocialErrorBanner error={params.error} />
      {user ? (
        <SocialComposer next={home} />
      ) : (
        <div className="social-cta-panel">
          <p>Read the global timeline without an account. Register with a PGP key to post, reply, follow, and like.</p>
          <div className="social-cta-row">
            <a href={register} className="social-nav-cta">
              Register with PGP
            </a>
            <a href={login}>Log in</a>
          </div>
        </div>
      )}
      <div className="social-feed">
        {timeline.posts.length === 0 ? <p className="social-muted">No posts yet. Be the first.</p> : null}
        {timeline.posts.map(post => (
          <SocialPostCard key={post.id} post={post} viewer={user} next={home} />
        ))}
      </div>
      <SocialPager path={home} page={timeline.page} hasMore={timeline.hasMore} />
    </>
  )
}
