import { headers } from 'next/headers'
import { CannabisLeaf } from '@/components/cannabis-leaf'
import { currentUser, hasPaidBadge, isSocialAdmin } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import { activePosts, suggestedMembers } from '@/lib/social/service'
import { unreadCount } from '@/lib/social/dm'
import { onionUrl } from '@/lib/onion'
import { SocialAvatar } from './avatar'
import { SocialAdminBadge } from './admin-badge'
import { SocialPaidBadge } from './paid-badge'
import { HiddenPreview } from './hidden-preview'
import { TelegramSupportButton } from '@/components/telegram-support-button'
import { SocialNotifyBadge } from './notify-badge'
import { SocialMessageBadge } from './message-badge'
import { unreadNotificationCount } from '@/lib/social/notifications'
import { SocialTrending } from './trending'
import { SocialSwapCard } from './swap-card'

export async function SocialShell({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  const headerList = await headers()
  const previewName = headerList.get('x-preview-subdomain')
  const [home, following, search, bookmarks, lists, login, register, rules, admin, profile, settings, verified, notifications, creator, messages, members, active, unread, unreadMessages] =
    await Promise.all([
      socialHref('/social'),
      socialHref('/social/following'),
      socialHref('/social/search'),
      socialHref('/social/bookmarks'),
      socialHref('/social/lists'),
      socialHref('/social/login'),
      socialHref('/social/register'),
      socialHref('/social/rules'),
      socialHref('/social/admin'),
      user ? socialHref(`/social/u/${user.username}`) : Promise.resolve(''),
      socialHref('/social/settings'),
      socialHref('/social/verified'),
      socialHref('/social/notifications'),
      socialHref('/social/creator'),
      socialHref('/social/messages'),
      user ? suggestedMembers(user, 6) : Promise.resolve([]),
      user ? activePosts(user, 5) : Promise.resolve([]),
      user ? unreadNotificationCount(user) : Promise.resolve(0),
      user ? unreadCount(user) : Promise.resolve(0)
    ])
  const memberHrefs = await Promise.all(members.map(member => socialHref(`/social/u/${member.username}`)))
  const activeHrefs = await Promise.all(active.map(post => socialHref(`/social/p/${post.id}`)))

  const nav = (
    <nav className="social-nav" aria-label="Social">
      {user ? (
        <>
          <a href={home}>Global</a>
          <a href={following}>Following</a>
          <a href={notifications} className="social-notify-link">
            Notifications
            <SocialNotifyBadge initial={unread} />
          </a>
          <a href={search}>Search</a>
          <a href={bookmarks}>Bookmarks</a>
          <a href={lists}>Lists</a>
        </>
      ) : null}
      <a href={rules}>Rules</a>
      {user ? (
        <>
          <a href={profile}>@{user.username}</a>
          <a href={settings}>Settings</a>
          <a href={verified}>Get verified</a>
          <a href={creator}>Creator</a>
          <a href={messages} className="social-notify-link">
            Messages
            <SocialMessageBadge initial={unreadMessages} />
          </a>
          {isSocialAdmin(user) ? <a href={admin}>Admin</a> : null}
          <form action="/api/social/auth/logout" method="post" className="inline">
            <HiddenPreview previewName={previewName} />
            <button type="submit">Sign out</button>
          </form>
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
  )

  const brand = (
    <section className="social-hero">
      <div className="social-hero-mark">
        <CannabisLeaf className="h-14 w-14" />
      </div>
      <div className="min-w-0">
        <p className="social-kicker">Leprechaun Swap</p>
        <h1 className="social-title">Leprechaun Social</h1>
        <p className="social-lead">No email, no password, no phone. Your private key stays on your machine.</p>
      </div>
    </section>
  )

  return (
    <div className="social-shell">
      <header className="social-brand-strip">{brand}</header>

      <aside className="social-rail social-rail-left">
        <div className="social-rail-nav">{nav}</div>
        {user ? (
          <section className="social-side-card">
            <div className="social-card-meta">
              <SocialAvatar
                fingerprint={user.pgp_fingerprint}
                username={user.username}
                avatarUpdatedAt={user.avatar_updated_at}
                size={48}
              />
              <div>
                <a href={profile} className="social-card-name">
                  @{user.username}
                </a>
                {hasPaidBadge(user) ? <SocialPaidBadge /> : null}
                {isSocialAdmin(user) ? <SocialAdminBadge size="sm" /> : null}
              </div>
            </div>
            <p className="social-fingerprint">
              PGP fingerprint
              <code>{user.pgp_fingerprint}</code>
            </p>
          </section>
        ) : (
          <section className="social-side-card">
            <p className="social-muted">Sign in with your PGP key to post, follow, and reply.</p>
            <div className="social-cta-row">
              <a href={login}>Log in</a>
              <a href={register} className="social-nav-cta">
                Register
              </a>
            </div>
          </section>
        )}
      </aside>

      <div className="social-main">
        <div className="social-mobile-chrome">
          {brand}
          {nav}
        </div>
        <div className="social-support-inline">
          <TelegramSupportButton tone="inline" />
        </div>
        {user ? <SocialTrending mobile viewer={user} /> : null}
        <SocialSwapCard mobile />
        <div className="social-body">{children}</div>
      </div>

      <aside className="social-rail social-rail-right">
        <SocialSwapCard />
        {user ? <SocialTrending viewer={user} /> : null}
        {user ? (
          <section className="social-side-card">
            <h2>Rules</h2>
            <ol className="social-side-list">
              <li>No child sexual abuse material or any sexual content involving minors. Zero tolerance, instant ban.</li>
              <li>No doxxing or posting people’s private info.</li>
              <li>No spam or scams.</li>
              <li>No impersonation.</li>
              <li>Paid and 18+ posts need consent from everyone depicted, and those people must be adults.</li>
            </ol>
            <a href={rules}>Read the rules</a>
          </section>
        ) : null}
        {members.length > 0 ? (
          <section className="social-side-card">
            <h2>Who to follow</h2>
            <ul className="social-side-list">
              {members.map((member, index) => (
                <li key={member.username}>
                  <a href={memberHrefs[index]} className="social-side-member">
                    <SocialAvatar
                      fingerprint={member.pgp_fingerprint}
                      username={member.username}
                      avatarUpdatedAt={member.avatar_updated_at}
                      size={28}
                    />
                    @{member.username}
                    {member.username === 'snifflz' || member.paid_verified ? <SocialPaidBadge /> : null}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {active.length > 0 ? (
          <section className="social-side-card">
            <h2>Active posts</h2>
            <ul className="social-side-list">
              {active.map((post, index) => (
                <li key={post.id}>
                  <a href={activeHrefs[index]}>
                    @{post.username}: {post.body.slice(0, 80)}
                    {post.body.length > 80 ? '…' : ''}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section className="social-side-card">
          <h2>Onion</h2>
          <p className="social-muted">The same Social pages are on the Tor mirror.</p>
          <a href={onionUrl('/social')}>Open the onion site</a>
        </section>
      </aside>
    </div>
  )
}
