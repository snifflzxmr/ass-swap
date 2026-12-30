import { headers } from 'next/headers'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { creatorDashboard } from '@/lib/social/creator'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/creator', true)
}

export default async function CreatorPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireSocialUser('/social/creator')
  const params = await searchParams
  const previewName = (await headers()).get('x-preview-subdomain')
  const dash = await creatorDashboard(user)
  const settings = await socialHref('/social/settings')

  return (
    <div className="social-panel">
      <h2>Creator dashboard</h2>
      <SocialErrorBanner error={params.error} />
      <p className="social-muted">Totals come from verified Monero payments. Buyer identities are Social handles only.</p>
      <ul className="social-dash-stats">
        <li>Active subscribers: {dash.subscriberCount}</li>
        <li>
          Subscriptions verified: {dash.subscribeCount} · {dash.subscribeXmr} XMR
        </li>
        <li>
          Unlocks: {dash.unlockCount} · {dash.unlockXmr} XMR
        </li>
        <li>
          Tips: {dash.tipCount} · {dash.tipXmr} XMR
        </li>
        <li>
          Secret vault: {dash.secretCount} · {dash.secretXmr} XMR
        </li>
        <li>
          Paid messages: {dash.dmCount} · {dash.dmXmr} XMR
        </li>
      </ul>
      <h3>Active subscriptions</h3>
      {dash.activeSubscribers.length === 0 ? <p className="social-muted">None right now.</p> : null}
      <ul className="social-side-list">
        {dash.activeSubscribers.map(row => (
          <li key={row.username}>
            @{row.username} · ends {row.expires_at.slice(0, 10)}
          </li>
        ))}
      </ul>
      <h3>Locked posts</h3>
      {dash.lockedPosts.length === 0 ? <p className="social-muted">No subscriber, PPV, or Secret posts yet.</p> : null}
      <ul className="social-side-list">
        {await Promise.all(
          dash.lockedPosts.map(async post => (
            <li key={post.id}>
              <a href={await socialHref(`/social/p/${post.id}`)}>
                {post.visibility}
                {post.ppv_usd ? ` · $${post.ppv_usd}` : ''} · {post.body.slice(0, 60) || 'Media post'}
              </a>
            </li>
          ))
        )}
      </ul>
      <h3>Pricing</h3>
      <p>
        Monthly ${user.subscription_usd || '—'} · Secret ${user.secret_usd || '—'} ·{' '}
        {user.secret_term === 'days30' ? '30-day Secret' : 'Lifetime Secret'}
      </p>
      <p>
        <a href={settings}>Edit creator settings</a>
      </p>
      <form action="/api/social/creator" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <input type="hidden" name="address" value={user.creator_xmr_address ?? ''} />
        <input type="hidden" name="affirm" value={user.creator_affirmed ? '1' : ''} />
        <input type="hidden" name="enable" value={user.creator_enabled ? '1' : ''} />
        <input type="hidden" name="secretTerm" value={user.secret_term ?? 'lifetime'} />
        <input type="hidden" name="secretWithSub" value={user.secret_with_sub ? '1' : ''} />
        <input type="hidden" name="secretBlurb" value={user.secret_blurb ?? ''} />
        <input type="hidden" name="profileAdult" value={user.profile_adult ? '1' : ''} />
        <label>
          Monthly subscription USD
          <input name="subscriptionUsd" inputMode="decimal" defaultValue={user.subscription_usd ?? ''} />
        </label>
        <label>
          Secret vault USD
          <input name="secretUsd" inputMode="decimal" defaultValue={user.secret_usd ?? ''} />
        </label>
        <button type="submit">Save prices</button>
      </form>
    </div>
  )
}
