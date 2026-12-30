import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialAvatar } from '@/components/social/avatar'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPager } from '@/components/social/pager'
import { SocialPaidBadge } from '@/components/social/paid-badge'
import { SocialPostCard } from '@/components/social/post-card'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { SocialError } from '@/lib/social/http'
import { listMembers, listTimeline } from '@/lib/social/lists'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/lists', true)
}

export default async function ListFeedPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ page?: string; error?: string }>
}) {
  const { id } = await params
  const query = await searchParams
  const user = await requireSocialUser(`/social/lists/${id}`)
  let feed
  let members
  try {
    feed = await listTimeline(user, id, Number(query.page ?? '1'))
    members = await listMembers(user, id)
  } catch (error) {
    if (error instanceof SocialError && error.status === 404) notFound()
    throw error
  }
  const path = await socialHref(`/social/lists/${id}`)
  const previewName = (await headers()).get('x-preview-subdomain')
  const memberHrefs = await Promise.all(members.map(member => socialHref(`/social/u/${member.username}`)))

  return (
    <>
      <SocialErrorBanner error={query.error} />
      <div className="social-panel">
        <h2>{feed.list.name}</h2>
        <p className="social-muted">Private list feed.</p>
        <form action={`/api/social/lists/${id}/rename`} method="post" className="social-form">
          <HiddenPreview previewName={previewName} />
          <input type="hidden" name="next" value={path} />
          <label>
            Rename list
            <input name="name" maxLength={40} defaultValue={feed.list.name} />
          </label>
          <button type="submit">Rename list</button>
        </form>
        <form action={`/api/social/lists/${id}/add`} method="post" className="social-form">
          <HiddenPreview previewName={previewName} />
          <input type="hidden" name="next" value={path} />
          <label>
            Add account
            <input name="username" maxLength={24} placeholder="username" />
          </label>
          <button type="submit">Add to list</button>
        </form>
        <ul className="social-side-list">
          {members.map((member, index) => (
            <li key={member.username} className="social-side-member">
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
              <form action={`/api/social/lists/${id}/remove`} method="post">
                <HiddenPreview previewName={previewName} />
                <input type="hidden" name="next" value={path} />
                <input type="hidden" name="username" value={member.username} />
                <button type="submit">Remove</button>
              </form>
            </li>
          ))}
        </ul>
        <form action={`/api/social/lists/${id}/delete`} method="post">
          <HiddenPreview previewName={previewName} />
          <button type="submit">Delete list</button>
        </form>
      </div>
      <div className="social-feed">
        {feed.posts.length === 0 ? <p className="social-muted">Add accounts to fill this feed.</p> : null}
        {feed.posts.map(post => (
          <SocialPostCard key={post.id} post={post} viewer={user} next={path} />
        ))}
      </div>
      <SocialPager path={path} page={feed.page} hasMore={feed.hasMore} />
    </>
  )
}
