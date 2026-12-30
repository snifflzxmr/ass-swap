import { headers } from 'next/headers'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialAvatar } from '@/components/social/avatar'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPaidBadge } from '@/components/social/paid-badge'
import { SocialPostCard } from '@/components/social/post-card'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { searchSocial } from '@/lib/social/search'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/search', true)
}

export default async function SearchPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string; error?: string }>
}) {
  const user = await requireSocialUser('/social/search')
  const params = await searchParams
  const previewName = (await headers()).get('x-preview-subdomain')
  const path = await socialHref('/social/search')
  const query = String(params.q ?? '').trim()
  const results = query ? await searchSocial(user, query) : null
  const peopleHrefs = results ? await Promise.all(results.people.map(person => socialHref(`/social/u/${person.username}`))) : []
  const tagHrefs = results ? await Promise.all(results.tags.map(row => socialHref(`/social/tag/${row.tag}`))) : []

  return (
    <div className="social-panel">
      <h2>Search</h2>
      <SocialErrorBanner error={params.error} />
      <form action={path} method="get" className="social-form">
        {previewName ? <HiddenPreview previewName={previewName} /> : null}
        <label>
          Posts, people, and tags
          <input name="q" type="search" maxLength={80} defaultValue={query} placeholder="Search Social" />
        </label>
        <p className="social-muted">Search queries are not stored.</p>
        <button type="submit">Search</button>
      </form>
      {results ? (
        <>
          {results.people.length > 0 ? (
            <section>
              <h3>People</h3>
              <ul className="social-side-list">
                {results.people.map((person, index) => (
                  <li key={person.username}>
                    <a href={peopleHrefs[index]} className="social-side-member">
                      <SocialAvatar
                        fingerprint={person.pgp_fingerprint}
                        username={person.username}
                        avatarUpdatedAt={person.avatar_updated_at}
                        size={28}
                      />
                      @{person.username}
                      {person.username === 'snifflz' || person.paid_verified ? <SocialPaidBadge /> : null}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {results.tags.length > 0 ? (
            <section>
              <h3>Tags</h3>
              <ul className="social-side-list">
                {results.tags.map((row, index) => (
                  <li key={row.tag}>
                    <a href={tagHrefs[index]}>
                      #{row.tag} · {row.posts}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section>
            <h3>Posts</h3>
            {results.posts.length === 0 ? <p className="social-muted">No posts matched.</p> : null}
            <div className="social-feed">
              {results.posts.map(post => (
                <SocialPostCard key={post.id} post={post} viewer={user} next={`${path}?q=${encodeURIComponent(results.query)}`} />
              ))}
            </div>
          </section>
        </>
      ) : (
        <p className="social-muted">Search posts, people, and hashtags.</p>
      )}
    </div>
  )
}
