import { headers } from 'next/headers'
import type { SocialUser } from '@/lib/social/auth'
import { isSocialAdmin } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import type { TimelineItem } from '@/lib/social/service'
import { renderSocialHtml } from '@/lib/social/render'
import { SocialAvatar } from './avatar'
import { SocialAdminBadge } from './admin-badge'
import { SocialPaidBadge } from './paid-badge'
import { HiddenPreview } from './hidden-preview'
import { SocialReportForm } from './report-form'
import { SocialPostMedia } from './post-media'
import { SocialListingCard } from './listing-card'
import { listingPreviewForBody } from '@/lib/social/bazaar-listing'
import { SocialLikeForm, SocialReplyCount, SocialRepostForm } from './action-forms'
import { SocialPollCard } from './poll-card'
import { SocialQuoteCard } from './quote-card'
import { withinEditWindow } from '@/lib/social/edits'
import { SocialAdultGate } from './adult-gate'
import { SocialTipForm } from './tip-form'
import { monetizationOpen } from '@/lib/social/creator'
import { userByUsername } from '@/lib/social/accounts'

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
  const quoteHref = await socialHref(`/social/quote/${post.id}`)
  const editHref = await socialHref(`/social/p/${post.id}/edit`)
  const admin = viewer ? isSocialAdmin(viewer) : false
  const listing = post.locked ? null : await listingPreviewForBody(post.body)
  const canEdit = Boolean(viewer && viewer.id === post.user_id && withinEditWindow(post.created_at))
  const author = await userByUsername(post.username)
  const canTip = Boolean(viewer && author && viewer.id !== post.user_id && monetizationOpen(author) && !post.locked)

  return (
    <article className="social-card" data-social-post={post.id}>
      <a href={profile} className="social-card-avatar">
        <SocialAvatar
          fingerprint={post.pgp_fingerprint}
          username={post.username}
          avatarUpdatedAt={post.author_avatar_updated_at}
          size={48}
          alt=""
        />
      </a>
      <div className="min-w-0 flex-1">
        <div className="social-card-meta">
          <a href={profile} className="social-card-name">
            @{post.username}
          </a>
          {post.paidBadge ? <SocialPaidBadge /> : null}
          {post.isAdmin ? <SocialAdminBadge size="sm" /> : null}
          {post.verified ? <span className="social-verified">Verified signature</span> : null}
          {post.adult ? <span className="social-muted">18+</span> : null}
          <a href={thread} className="social-card-time">
            {when(post.created_at)}
          </a>
          {post.edited ? <span className="social-edited">Edited</span> : null}
        </div>
        <SocialAdultGate adult={post.adult}>
        {post.locked ? (
          <div className="social-locked">
            <p className="social-locked-label">
              {post.visibility === 'ppv' ? `Pay-per-view · $${post.ppv_usd ?? ''}` : 'Subscribers only'}
            </p>
            <SocialPostMedia media={post.media ?? []} />
            {viewer && viewer.id !== post.user_id ? (
              post.visibility === 'ppv' ? (
                <form action="/api/social/unlock" method="post">
                  <HiddenPreview previewName={previewName} />
                  <input type="hidden" name="postId" value={post.id} />
                  <button type="submit">Unlock</button>
                </form>
              ) : (
                <form action="/api/social/subscribe" method="post">
                  <HiddenPreview previewName={previewName} />
                  <input type="hidden" name="username" value={post.username} />
                  <button type="submit">Subscribe</button>
                </form>
              )
            ) : null}
          </div>
        ) : (
          <>
            <div className="social-card-body" dangerouslySetInnerHTML={{ __html: await renderSocialHtml(post.body) }} />
            <SocialPostMedia media={post.media ?? []} />
            {post.quote ? <SocialQuoteCard quote={post.quote} /> : null}
            {post.poll ? (
              <SocialPollCard postId={post.id} poll={post.poll} viewer={viewer} next={next} previewName={previewName} />
            ) : null}
            {listing ? <SocialListingCard listing={listing} /> : null}
          </>
        )}
        </SocialAdultGate>
        <div className="social-card-actions">
          <SocialReplyCount postId={post.id} count={post.reply_count} href={thread} />
          {viewer ? (
            <>
              <SocialLikeForm
                postId={post.id}
                liked={post.liked}
                likeCount={post.like_count}
                next={next}
                previewName={previewName}
              />
              {!post.parent_id ? (
                <SocialRepostForm
                  postId={post.id}
                  reposted={post.reposted}
                  repostCount={post.repost_count}
                  next={next}
                  previewName={previewName}
                />
              ) : null}
              <form action={`/api/social/posts/${post.id}/bookmark`} method="post">
                <HiddenPreview previewName={previewName} />
                <input type="hidden" name="next" value={next} />
                <button type="submit">{post.bookmarked ? 'Bookmarked' : 'Bookmark'}</button>
              </form>
              {showReply ? (
                <a href={`${thread}#reply`}>Reply</a>
              ) : null}
              {post.locked ? null : <a href={quoteHref}>Quote</a>}
              {canEdit ? <a href={editHref}>Edit</a> : null}
              {viewer.id === post.user_id || admin ? (
                <form action={`/api/social/posts/${post.id}/delete`} method="post">
                  <HiddenPreview previewName={previewName} />
                  <input type="hidden" name="next" value={next} />
                  <button type="submit">Delete</button>
                </form>
              ) : null}
              {canTip ? <SocialTipForm username={post.username} postId={post.id} next={next} previewName={previewName} /> : null}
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
