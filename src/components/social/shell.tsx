import { headers } from 'next/headers'
import { CannabisLeaf } from '@/components/cannabis-leaf'
import { currentUser, isSocialAdmin } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import { SocialAvatar } from './avatar'
import { SocialAdminBadge } from './admin-badge'
import { HiddenPreview } from './hidden-preview'

export async function SocialShell({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  const headerList = await headers()
  const previewName = headerList.get('x-preview-subdomain')
  const [home, following, login, register, rules, admin, profile, settings] = await Promise.all([
    socialHref('/social'),
    socialHref('/social/following'),
    socialHref('/social/login'),
    socialHref('/social/register'),
    socialHref('/social/rules'),
    socialHref('/social/admin'),
    user ? socialHref(`/social/u/${user.username}`) : Promise.resolve(''),
    socialHref('/social/settings')
  ])

  return (
    <div className="social-shell">
      <section className="social-hero">
        <div className="social-hero-mark">
          <CannabisLeaf className="h-14 w-14" />
        </div>
        <div className="min-w-0">
          <p className="social-kicker">Leprechaun Swap</p>
          <h1 className="social-title">Leprechaun Social</h1>
          <p className="social-lead">
            A PGP-only social network. No email, no password, no phone. Your private key stays on your machine.
          </p>
        </div>
      </section>

      <nav className="social-nav" aria-label="Social">
        <a href={home}>Global</a>
        <a href={following}>Following</a>
        <a href={rules}>Rules</a>
        {user ? (
          <>
            <a href={profile}>@{user.username}</a>
            <a href={settings}>Settings</a>
            {isSocialAdmin(user) ? <a href={admin}>Admin</a> : null}
            <form action="/api/social/auth/logout" method="post" className="inline">
              <HiddenPreview previewName={previewName} />
              <button type="submit">Sign out</button>
            </form>
            <span className="social-nav-user">
              <SocialAvatar fingerprint={user.pgp_fingerprint} size={28} />
              {isSocialAdmin(user) ? <SocialAdminBadge size="sm" /> : null}
            </span>
          </>
        ) : (
          <>
            <a href={login}>Log in</a>
            <a href={register} className="social-nav-cta">
              Register
            </a>
          </>
        )}
      </nav>
      <div className="social-body">{children}</div>
    </div>
  )
}
