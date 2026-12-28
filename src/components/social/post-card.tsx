import { headers } from 'next/headers'
import type { SocialUser } from '@/lib/social/auth'
import { isSocialAdmin } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import type { TimelineItem } from '@/lib/social/service'
import { renderPostHtml } from '@/lib/social/text'
import { SocialAvatar } from './avatar'
import { SocialAdminBadge } from './admin-badge'
import { HiddenPreview } from './hidden-preview'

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
          {post.isAdmin ? <SocialAdminBadge size="sm" /> : null}
          {post.verified ? <span className="social-verified">Verified signature</span> : null}
          <a href={thread} className="social-card-time">
            {when(post.created_at)}
          </a>
        </div>
        <div className="social-card-body" dangerouslySetInnerHTML={{ __html: renderPostHtml(post.body) }} />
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
              <details className="social-report">
                <summary>Report</summary>
                <form action="/api/social/report" method="post" className="social-report-form">
                  <HiddenPreview previewName={previewName} />
                  <input type="hidden" name="targetType" value="post" />
                  <input type="hidden" name="targetId" value={post.id} />
                  <input type="hidden" name="next" value={next} />
                  <label>
                    Why
                    <input name="reason" required maxLength={400} />
                  </label>
                  <button type="submit">Send report</button>
                </form>
              </details>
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
