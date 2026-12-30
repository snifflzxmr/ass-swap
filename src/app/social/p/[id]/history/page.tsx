import { notFound } from 'next/navigation'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { postHistory } from '@/lib/social/edits'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { renderSocialHtml } from '@/lib/social/render'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social', true)
}

function when(iso: string): string {
  return iso.replace('T', ' ').replace(/\.\d+Z$/, ' UTC')
}

export default async function PostHistoryPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string }>
}) {
  const { id } = await params
  const query = await searchParams
  await requireSocialUser(`/social/p/${id}/history`)
  const history = await postHistory(id)
  if (!history) notFound()
  const thread = await socialHref(`/social/p/${history.current.id}`)
  const versionHtml = await Promise.all(history.versions.map(version => renderSocialHtml(version.body)))
  const currentHtml = await renderSocialHtml(history.current.body)
  return (
    <div className="social-panel">
      <h2>Edit history</h2>
      <SocialErrorBanner error={query.error} />
      <p className="social-muted">
        <a href={thread}>Back to post</a>
      </p>
      {history.versions.length === 0 ? <p className="social-muted">This post has not been edited.</p> : null}
      <ol className="social-history">
        {history.versions.map((version, index) => (
          <li key={version.id}>
            <p className="social-muted">{index === 0 ? 'Original' : `Version ${index + 1}`} · saved {when(version.created_at)}</p>
            <div className="social-card-body" dangerouslySetInnerHTML={{ __html: versionHtml[index] ?? '' }} />
          </li>
        ))}
        <li>
          <p className="social-muted">
            Current{history.current.edited_at ? ` · edited ${when(history.current.edited_at)}` : ''}
          </p>
          <div className="social-card-body" dangerouslySetInnerHTML={{ __html: currentHtml }} />
        </li>
      </ol>
    </div>
  )
}
