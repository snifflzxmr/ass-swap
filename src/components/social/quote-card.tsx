import { socialHref } from '@/lib/social/href'
import type { QuotePreview } from '@/lib/social/service'
import { renderSocialHtml } from '@/lib/social/render'
import { SocialPostMedia } from './post-media'

export async function SocialQuoteCard({ quote }: { quote: QuotePreview }) {
  if (quote.unavailable) {
    const hidden =
      quote.hidden === 'muted' ? 'Post hidden (muted)' : quote.hidden === 'adult' ? 'Post hidden (18+)' : 'This post is unavailable.'
    return (
      <aside className="social-quote-card">
        <p className="social-muted">{hidden}</p>
      </aside>
    )
  }
  const thread = await socialHref(`/social/p/${quote.id}`)
  const profile = await socialHref(`/social/u/${quote.username}`)
  return (
    <aside className="social-quote-card">
      <a href={profile} className="social-card-name">
        @{quote.username}
      </a>
      <div className="social-card-body" dangerouslySetInnerHTML={{ __html: await renderSocialHtml(quote.body) }} />
      <SocialPostMedia media={quote.media ?? []} />
      <a href={thread}>View post</a>
    </aside>
  )
}
