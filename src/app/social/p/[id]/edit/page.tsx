import { notFound, redirect } from 'next/navigation'
import { SocialComposer } from '@/components/social/composer'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPostCard } from '@/components/social/post-card'
import { withinEditWindow } from '@/lib/social/edits'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref, withQuery } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { decoratePosts, getPost } from '@/lib/social/service'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social', true)
}

export default async function EditPostPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string }>
}) {
  const { id } = await params
  const query = await searchParams
  const viewer = await requireSocialUser(`/social/p/${id}/edit`)
  const post = await getPost(id)
  if (!post || post.deleted_at) notFound()
  const thread = await socialHref(`/social/p/${post.id}`)
  if (post.user_id !== viewer.id) redirect(withQuery(thread, { error: 'You cannot edit that post.' }))
  if (!withinEditWindow(post.created_at)) redirect(withQuery(thread, { error: 'Posts can be edited for 15 minutes.' }))
  const [item] = await decoratePosts([post], viewer)
  if (!item) notFound()
  return (
    <div className="social-panel">
      <h2>Edit post</h2>
      <SocialErrorBanner error={query.error} />
      <p className="social-muted">Edits are allowed for 15 minutes. Earlier versions stay on the history page.</p>
      <SocialPostCard post={item} viewer={viewer} next={thread} showReply={false} />
      <SocialComposer editPostId={item.id} next={thread} defaultBody={item.body} />
    </div>
  )
}
