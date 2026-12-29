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
  title: 'Leprechaun Social',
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
  const register = await socialHref('/social/register')
  const login = await socialHref('/social/login')
  const rules = await socialHref('/social/rules')

  if (!user) {
    return (
      <div className="social-panel">
        <h2>Leprechaun Social</h2>
        <p>
          Sign up with a username and a PGP public key. The site encrypts a one-time challenge to that key. You decrypt it yourself and paste
          the code back. No email, no password, and no phone.
        </p>
        <ol className="social-side-list">
          <li>No child sexual abuse material or any sexual content involving minors. Zero tolerance, instant ban.</li>
          <li>No doxxing or posting people’s private info.</li>
          <li>No spam or scams.</li>
          <li>No impersonation.</li>
        </ol>
        <div className="social-cta-row">
          <a href={register} className="social-nav-cta">
            Register
          </a>
          <a href={login}>Log in</a>
          <a href={rules}>Rules</a>
        </div>
      </div>
    )
  }

  const page = Number(params.page ?? '1')
  const timeline = await globalTimeline(user, page)
  const home = await socialHref('/social')

  return (
    <>
      <SocialErrorBanner error={params.error} />
      <SocialComposer next={home} />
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
