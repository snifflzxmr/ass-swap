import { notFound } from 'next/navigation'
import { SocialComposer } from '@/components/social/composer'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialQuoteCard } from '@/components/social/quote-card'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { decoratePosts, getPost } from '@/lib/social/service'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social', true)
}

export default async function QuotePage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string }>
}) {
  const { id } = await params
  const query = await searchParams
  const viewer = await requireSocialUser(`/social/quote/${id}`)
  const post = await getPost(id)
  if (!post || post.deleted_at) notFound()
  const [item] = await decoratePosts([post], viewer)
  if (!item || item.locked) notFound()
  const home = await socialHref('/social')
  return (
    <div className="social-panel">
      <h2>Quote post</h2>
      <SocialErrorBanner error={query.error} />
      <SocialQuoteCard
        quote={{
          id: item.id,
          username: item.username,
          body: item.body,
          created_at: item.created_at,
          unavailable: false,
          media: item.media
        }}
      />
      <SocialComposer quoteId={item.id} next={home} />
    </div>
  )
}
