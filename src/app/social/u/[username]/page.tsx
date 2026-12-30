import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { SocialReportForm } from '@/components/social/report-form'
import { SocialAvatar } from '@/components/social/avatar'
import { SocialBanner } from '@/components/social/banner'
import { SocialFollowForm, SocialProfileCounts } from '@/components/social/action-forms'
import { SocialLiveRoot } from '@/components/social/live'
import { SocialAdminBadge } from '@/components/social/admin-badge'
import { SocialPaidBadge } from '@/components/social/paid-badge'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPostCard } from '@/components/social/post-card'
import { SocialAdultGate } from '@/components/social/adult-gate'
import { SocialTipForm } from '@/components/social/tip-form'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { hasPaidBadge, isSocialAdmin } from '@/lib/social/auth'
import { asFlag } from '@/lib/bazaar/flags'
import { normalizeBazaarShopUrl } from '@/lib/social/bazaar-shop'
import { CannabisLeaf } from '@/components/cannabis-leaf'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref, withQuery } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { profilePosts } from '@/lib/social/service'
import { listUserLists } from '@/lib/social/lists'
import { isMuted } from '@/lib/social/mutes'
import { asFlag } from '@/lib/bazaar/flags'
import { renderSocialHtml } from '@/lib/social/render'
import { lockedCounts, monetizationOpen, secretVaultFor, subscriptionState } from '@/lib/social/creator'
import { hasSecretAccess } from '@/lib/social/access'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  return socialGenericMetadata('/social', true)
}

export default async function ProfilePage({
  params,
  searchParams
}: {
  params: Promise<{ username: string }>
  searchParams: Promise<{ page?: string; error?: string; tab?: string }>
}) {
  const { username } = await params
  const query = await searchParams
  const viewer = await requireSocialUser(`/social/u/${decodeURIComponent(username)}`)
  const tab = query.tab === 'media' || query.tab === 'locked' || query.tab === 'secret' ? query.tab : 'all'
  if (tab === 'secret') {
    const peek = await profilePosts(decodeURIComponent(username), viewer, 1, 'all')
    if (!peek) notFound()
    if (!(await hasSecretAccess(viewer, peek.user.id))) notFound()
  }
  const profile = await profilePosts(decodeURIComponent(username), viewer, Number(query.page ?? '1'), tab)
  if (!profile) notFound()
  const previewName = (await headers()).get('x-preview-subdomain')
  const path = await socialHref(`/social/u/${profile.user.username}`)
  const joined = profile.user.created_at.slice(0, 10)
  const shopUrl = profile.user.bazaar_shop_url ? normalizeBazaarShopUrl(profile.user.bazaar_shop_url) : ''
  const selling = monetizationOpen(profile.user)
  const sub = selling && viewer.id !== profile.user.id ? await subscriptionState(viewer, profile.user.id) : null
  const vault = selling ? await secretVaultFor(viewer, profile.user) : null
  const counts = await lockedCounts(profile.user.id)
  const adult = asFlag(profile.user.profile_adult)
  const muted = viewer.id !== profile.user.id ? await isMuted(viewer, profile.user.id) : false

  return (
    <>
      <SocialLiveRoot profileUser={profile.user.username}>
      <SocialErrorBanner error={query.error} />
      <SocialAdultGate adult={adult}>
      <section className="social-profile social-profile-bannered">
        <SocialBanner username={profile.user.username} bannerUpdatedAt={profile.user.banner_updated_at} />
        <div className="social-profile-main">
        <SocialAvatar
          fingerprint={profile.user.pgp_fingerprint}
          username={profile.user.username}
          avatarUpdatedAt={profile.user.avatar_updated_at}
          size={88}
        />
        <div className="min-w-0">
          <div className="social-card-meta">
            <h2>@{profile.user.username}</h2>
            {hasPaidBadge(profile.user) ? <SocialPaidBadge place="profile" /> : null}
            {isSocialAdmin(profile.user) ? <SocialAdminBadge size="md" /> : null}
            {adult ? <span className="social-muted">18+</span> : null}
          </div>
          <p className="social-fingerprint">
            PGP fingerprint
            <code>{profile.user.pgp_fingerprint}</code>
          </p>
          <p className="social-muted">Joined {joined}</p>
          {profile.user.bio ? (
            <p className="social-card-body" dangerouslySetInnerHTML={{ __html: await renderSocialHtml(profile.user.bio) }} />
          ) : (
            <p>No bio yet.</p>
          )}
          <SocialProfileCounts username={profile.user.username} followers={profile.followers} following={profile.following} />
          {shopUrl ? (
            <p>
              <a className="social-shop-link" href={shopUrl} rel="noopener noreferrer nofollow">
                <CannabisLeaf className="social-shop-icon" />
                My Bazaar shop
              </a>
            </p>
          ) : null}
          {viewer && viewer.id === profile.user.id && !hasPaidBadge(profile.user) ? (
            <p>
              <a href={await socialHref('/social/verified')}>Get verified</a>
            </p>
          ) : null}
          {viewer && viewer.id !== profile.user.id ? (
            <form action="/api/social/messages/open" method="post">
              <HiddenPreview previewName={previewName} />
              <input type="hidden" name="username" value={profile.user.username} />
              <button type="submit">Message</button>
            </form>
          ) : null}
          {viewer && viewer.id !== profile.user.id && selling && profile.user.dm_inbox_usd ? (
            <form action="/api/social/messages/inbox" method="post">
              <HiddenPreview previewName={previewName} />
              <input type="hidden" name="username" value={profile.user.username} />
              <button type="submit">Pay ${profile.user.dm_inbox_usd} to message</button>
            </form>
          ) : null}
          {viewer && viewer.id !== profile.user.id ? (
            <SocialFollowForm
              username={profile.user.username}
              following={profile.isFollowing}
              next={path}
              previewName={previewName}
            />
          ) : null}
          {viewer && viewer.id !== profile.user.id ? (
            <form action={muted ? '/api/social/unmute' : '/api/social/mute'} method="post">
              <HiddenPreview previewName={previewName} />
              <input type="hidden" name="next" value={path} />
              <input type="hidden" name="username" value={profile.user.username} />
              <button type="submit">{muted ? 'Unmute' : 'Mute'}</button>
            </form>
          ) : null}
          {viewer && viewer.id !== profile.user.id
            ? (await listUserLists(viewer)).map(list => (
                <form key={list.id} action={`/api/social/lists/${list.id}/add`} method="post">
                  <HiddenPreview previewName={previewName} />
                  <input type="hidden" name="next" value={path} />
                  <input type="hidden" name="username" value={profile.user.username} />
                  <button type="submit">Add to {list.name}</button>
                </form>
              ))
            : null}
          {selling && viewer.id !== profile.user.id && profile.user.subscription_usd ? (
            <form action="/api/social/subscribe" method="post" className="social-subscribe">
              <HiddenPreview previewName={previewName} />
              <input type="hidden" name="username" value={profile.user.username} />
              <button type="submit">
                {sub?.active ? `Renew · $${profile.user.subscription_usd}/mo` : `Subscribe · $${profile.user.subscription_usd}/mo`}
              </button>
              {sub?.expiresAt ? (
                <p className="social-muted">
                  {sub.active ? `Subscription ends ${sub.expiresAt.slice(0, 10)}` : `Subscription ended ${sub.expiresAt.slice(0, 10)}`}
                </p>
              ) : null}
            </form>
          ) : null}
          {selling && viewer.id !== profile.user.id ? (
            <SocialTipForm username={profile.user.username} next={path} previewName={previewName} />
          ) : null}
          {viewer ? (
            <SocialReportForm previewName={previewName} targetType="profile" targetId={profile.user.username} next={path} />
          ) : null}
        </div>
        </div>
      </section>
      {vault?.selling ? (
        <section className="social-vault-card">
          <h3>Secret vault</h3>
          <p>{vault.count} {vault.count === 1 ? 'item' : 'items'}</p>
          {vault.blurb ? <p>{vault.blurb}</p> : <p className="social-muted">The creator has not added a description.</p>}
          <p>
            ${vault.price} · {vault.term === 'days30' ? '30-day access' : 'Lifetime access'}
            {vault.withSub ? ' · included with a subscription' : ''}
          </p>
          {vault.access ? (
            <p>
              <a href={withQuery(path, { tab: 'secret' })}>Open Secret vault</a>
              {vault.expiresAt ? <span className="social-muted"> · ends {vault.expiresAt.slice(0, 10)}</span> : null}
            </p>
          ) : viewer.id !== profile.user.id ? (
            <form action="/api/social/secret" method="post">
              <HiddenPreview previewName={previewName} />
              <input type="hidden" name="username" value={profile.user.username} />
              <button type="submit">Unlock</button>
            </form>
          ) : (
            <p>
              <a href={withQuery(path, { tab: 'secret' })}>Open Secret vault</a>
            </p>
          )}
        </section>
      ) : null}
      <nav className="social-profile-tabs" aria-label="Profile posts">
        <a href={path} aria-current={tab === 'all' ? 'page' : undefined}>All</a>
        <a href={withQuery(path, { tab: 'media' })} aria-current={tab === 'media' ? 'page' : undefined}>Media · {counts.media}</a>
        <a href={withQuery(path, { tab: 'locked' })} aria-current={tab === 'locked' ? 'page' : undefined}>Locked · {counts.locked}</a>
      </nav>
      <label className="social-block">
        Public key
        <textarea readOnly rows={8} className="font-mono text-xs" value={profile.user.pgp_public_key} />
      </label>
      <div className="social-feed">
        {profile.posts.map(post => (
          <SocialPostCard key={post.id} post={post} viewer={viewer} next={path} />
        ))}
      </div>
      <SocialPager path={tab === 'all' ? path : withQuery(path, { tab })} page={profile.page} hasMore={profile.hasMore} />
      </SocialAdultGate>
      </SocialLiveRoot>
    </>
  )
}
