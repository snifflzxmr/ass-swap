import { headers } from 'next/headers'
import type { SocialUser } from '@/lib/social/auth'
import { isSocialAdmin } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import type { TimelineItem } from '@/lib/social/service'
import { renderPostHtml } from '@/lib/social/text'
import { SocialAvatar } from './avatar'
import { SocialAdminBadge } from './admin-badge'
import { SocialPaidBadge } from './paid-badge'
import { HiddenPreview } from './hidden-preview'
import { SocialReportForm } from './report-form'
import { SocialPostMedia } from './post-media'
import { SocialListingCard } from './listing-card'
import { listingPreviewForBody } from '@/lib/social/bazaar-listing'

function when(iso: string): string {
  return iso.replace('T', ' ').replace(/\.\d+Z$/, ' UTC')
}

export async function SocialPostCard({
  post,
  viewer,
  next,
  showReply = true
}: {
  post: TimelineItem
  viewer: SocialUser | null
  next: string
  showReply?: boolean
}) {
  const headerList = await headers()
  const previewName = headerList.get('x-preview-subdomain')
  const profile = await socialHref(`/social/u/${post.username}`)
  const thread = await socialHref(`/social/p/${post.id}`)
  const admin = viewer ? isSocialAdmin(viewer) : false
  const listing = await listingPreviewForBody(post.body)

  return (
    <article className="social-card">
      <a href={profile} className="social-card-avatar">
        <SocialAvatar fingerprint={post.pgp_fingerprint} size={48} alt="" />
      </a>
      <div className="min-w-0 flex-1">
        <div className="social-card-meta">
          <a href={profile} className="social-card-name">
            @{post.username}
          </a>
          {post.paidBadge ? <SocialPaidBadge /> : null}
          {post.isAdmin ? <SocialAdminBadge size="sm" /> : null}
          {post.verified ? <span className="social-verified">Verified signature</span> : null}
          <a href={thread} className="social-card-time">
            {when(post.created_at)}
          </a>
        </div>
        <div className="social-card-body" dangerouslySetInnerHTML={{ __html: renderPostHtml(post.body) }} />
        <SocialPostMedia media={post.media ?? []} />
        {listing ? <SocialListingCard listing={listing} /> : null}
        <div className="social-card-actions">
          <a href={thread}>
            Replies {post.reply_count}
          </a>
          {viewer ? (
            <>
              <form action={`/api/social/posts/${post.id}/like`} method="post">
                <HiddenPreview previewName={previewName} />
                <input type="hidden" name="next" value={next} />
                <button type="submit">{post.liked ? 'Liked' : 'Like'} {post.like_count}</button>
              </form>
              {!post.parent_id ? (
                <form action={`/api/social/posts/${post.id}/repost`} method="post">
                  <HiddenPreview previewName={previewName} />
                  <input type="hidden" name="next" value={next} />
                  <button type="submit">{post.reposted ? 'Reposted' : 'Repost'} {post.repost_count}</button>
                </form>
              ) : null}
              {showReply ? (
                <a href={`${thread}#reply`}>Reply</a>
              ) : null}
              {viewer.id === post.user_id || admin ? (
                <form action={`/api/social/posts/${post.id}/delete`} method="post">
                  <HiddenPreview previewName={previewName} />
                  <input type="hidden" name="next" value={next} />
                  <button type="submit">Delete</button>
                </form>
              ) : null}
              <SocialReportForm previewName={previewName} targetType="post" targetId={post.id} next={next} />
            </>
          ) : (
            <span>
              {post.like_count} likes · {post.repost_count} reposts
            </span>
          )}
        </div>
      </div>
    </article>
  )
}
