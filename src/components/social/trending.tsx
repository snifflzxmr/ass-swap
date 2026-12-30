import type { SocialUser } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import { trendingTags } from '@/lib/social/search'

export async function SocialTrending({ mobile = false, viewer }: { mobile?: boolean; viewer: SocialUser }) {
  const tags = await trendingTags(viewer)
  if (tags.length === 0) return null
  const hrefs = await Promise.all(tags.map(row => socialHref(`/social/tag/${row.tag}`)))
  return (
    <section className={mobile ? 'social-side-card social-trending-mobile' : 'social-side-card'}>
      <h2>Trending</h2>
      <p className="social-muted">Tags from the last two days.</p>
      <ul className="social-side-list">
        {tags.map((row, index) => (
          <li key={row.tag}>
            <a href={hrefs[index]}>
              #{row.tag}
              <span className="social-muted"> · {row.posts}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
