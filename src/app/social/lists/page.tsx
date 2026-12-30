import { headers } from 'next/headers'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { listUserLists } from '@/lib/social/lists'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/lists', true)
}

export default async function ListsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireSocialUser('/social/lists')
  const params = await searchParams
  const lists = await listUserLists(user)
  const previewName = (await headers()).get('x-preview-subdomain')
  const hrefs = await Promise.all(lists.map(list => socialHref(`/social/lists/${list.id}`)))
  return (
    <div className="social-panel">
      <h2>Lists</h2>
      <SocialErrorBanner error={params.error} />
      <p className="social-muted">Lists are private. Each list has its own feed of posts from the accounts you add.</p>
      <form action="/api/social/lists" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          New list
          <input name="name" maxLength={40} placeholder="Night growers" />
        </label>
        <button type="submit">Create list</button>
      </form>
      {lists.length === 0 ? <p className="social-muted">No lists yet.</p> : null}
      <ul className="social-side-list">
        {lists.map((list, index) => (
          <li key={list.id}>
            <a href={hrefs[index]}>
              {list.name} · {list.member_count} {list.member_count === 1 ? 'account' : 'accounts'}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
