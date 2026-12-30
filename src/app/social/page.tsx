import { SocialComposer } from '@/components/social/composer'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPostCard } from '@/components/social/post-card'
import { SocialLiveRoot } from '@/components/social/live'
import { currentUser } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import { socialShareMetadata } from '@/lib/social/metadata'
import { globalTimeline } from '@/lib/social/service'

export const dynamic = 'force-dynamic'

export function generateMetadata() {
  return socialShareMetadata({
    title: 'Leprechaun Social',
    description: 'A privacy-first social network. Register with a username and a PGP key. No email, no password, and no phone.',
    path: '/social'
  })
}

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
      <div className="social-landing">
        <section className="social-landing-hero">
          <p className="social-kicker">PGP-only sign-up</p>
          <h2>Talk in public. Keep the keys.</h2>
          <p className="social-landing-pitch">
            Leprechaun Social is a privacy-first network for text and media, with no email, no password, and no phone. You register with a username and a PGP public key.
            The private key never leaves your machine.
          </p>
          <div className="social-cta-row">
            <a href={register} className="social-nav-cta">
              Register
            </a>
            <a href={login}>Log in</a>
          </div>
        </section>

        <ol className="social-steps">
          <li>
            <span>1</span>
            <strong>Paste your public key</strong>
            <p>Pick a username and paste an armored PGP public key. Secret keys are rejected.</p>
          </li>
          <li>
            <span>2</span>
            <strong>Decrypt the challenge</strong>
            <p>The site encrypts a one-time code to that key. Decrypt it offline with GnuPG, Kleopatra, or PGPony.</p>
          </li>
          <li>
            <span>3</span>
            <strong>Paste the code back</strong>
            <p>The account is created only after that proof. The challenge expires in 10 minutes and works once.</p>
          </li>
        </ol>

        <section className="social-landing-rules">
          <h3>House rules</h3>
          <ol>
            <li>No child sexual abuse material or any sexual content involving minors. Zero tolerance, instant ban.</li>
            <li>No doxxing or posting people’s private info.</li>
            <li>No spam or scams.</li>
            <li>No impersonation.</li>
            <li>Paid and 18+ posts need consent from everyone depicted, and those people must be adults.</li>
          </ol>
          <a href={rules}>Read the rules</a>
        </section>
      </div>
    )
  }

  const page = Number(params.page ?? '1')
  const timeline = await globalTimeline(user, page)
  const home = await socialHref('/social')

  return (
    <SocialLiveRoot feed="global" newestAt={timeline.posts[0]?.created_at}>
      <SocialErrorBanner error={params.error} />
      <SocialComposer next={home} />
      <div className="social-feed">
        {timeline.posts.length === 0 ? <p className="social-muted">No posts yet. Be the first.</p> : null}
        {timeline.posts.map(post => (
          <SocialPostCard key={post.id} post={post} viewer={user} next={home} />
        ))}
      </div>
      <SocialPager path={home} page={timeline.page} hasMore={timeline.hasMore} />
    </SocialLiveRoot>
  )
}
