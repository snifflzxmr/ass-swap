import { headers } from 'next/headers'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialAvatar } from '@/components/social/avatar'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPaidBadge } from '@/components/social/paid-badge'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { listNotifications, notificationLabel } from '@/lib/social/notifications'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/notifications', true)
}

function when(iso: string): string {
  return iso.replace('T', ' ').replace(/\.\d+Z$/, ' UTC')
}

export default async function NotificationsPage({
  searchParams
}: {
  searchParams: Promise<{ page?: string; error?: string }>
}) {
  const user = await requireSocialUser('/social/notifications')
  const params = await searchParams
  const page = Number(params.page ?? '1')
  const feed = await listNotifications(user, page)
  const path = await socialHref('/social/notifications')
  const previewName = (await headers()).get('x-preview-subdomain')
  const itemHrefs = await Promise.all(
    feed.items.map(async item => ({
      actor: await socialHref(`/social/u/${item.actor_username}`),
      post: item.post_id ? await socialHref(`/social/p/${item.post_id}`) : ''
    }))
  )

  return (
    <div className="social-panel">
      <div className="social-notify-head">
        <h2>Notifications</h2>
        {feed.unread > 0 ? (
          <form action="/api/social/notifications/read" method="post">
            <HiddenPreview previewName={previewName} />
            <input type="hidden" name="next" value={path} />
            <button type="submit">Mark all read</button>
          </form>
        ) : null}
      </div>
      <SocialErrorBanner error={params.error} />
      <p className="social-muted">In-app only. Nothing is emailed or pushed. Notices older than 90 days are removed.</p>
      {feed.items.length === 0 ? <p className="social-muted">No notifications yet.</p> : null}
      <ul className="social-notify-list">
        {feed.items.map((item, index) => {
          const hrefs = itemHrefs[index]
          const target = item.post_id && hrefs?.post ? hrefs.post : hrefs?.actor
          return (
            <li key={item.id} className={item.read_at ? 'social-notify-item' : 'social-notify-item social-notify-unread'}>
              <a href={hrefs?.actor} className="social-card-avatar">
                <SocialAvatar
                  fingerprint={item.actor_fingerprint}
                  username={item.actor_username}
                  avatarUpdatedAt={item.actor_avatar_updated_at}
                  size={40}
                  alt=""
                />
              </a>
              <div className="min-w-0 flex-1">
                <p>
                  <a href={hrefs?.actor}>@{item.actor_username}</a>
                  {item.actor_username === 'snifflz' || item.actor_verified ? <SocialPaidBadge /> : null}{' '}
                  {notificationLabel(item.kind)}
                </p>
                <p className="social-card-time">{when(item.created_at)}</p>
                <div className="social-card-actions">
                  {target ? <a href={target}>Open</a> : null}
                  {!item.read_at ? (
                    <form action="/api/social/notifications/read" method="post">
                      <HiddenPreview previewName={previewName} />
                      <input type="hidden" name="next" value={path} />
                      <input type="hidden" name="id" value={item.id} />
                      <button type="submit">Mark read</button>
                    </form>
                  ) : null}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <SocialPager path={path} page={feed.page} hasMore={feed.hasMore} />
    </div>
  )
}
