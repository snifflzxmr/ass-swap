import { notFound } from 'next/navigation'
import { SocialComposer } from '@/components/social/composer'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { SocialPostCard } from '@/components/social/post-card'
import { currentUser } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'
import { threadFor } from '@/lib/social/service'

export const dynamic = 'force-dynamic'

export default async function PostPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string }>
}) {
  const { id } = await params
  const query = await searchParams
  const viewer = await currentUser()
  const thread = await threadFor(id, viewer)
  if (!thread?.root) notFound()
  const path = await socialHref(`/social/p/${thread.root.id}`)
  return (
    <>
      <SocialErrorBanner error={query.error} />
      <SocialPostCard post={thread.root} viewer={viewer} next={path} showReply={false} />
      {viewer ? <SocialComposer parentId={thread.root.id} next={path} /> : <p className="social-muted">Log in to reply.</p>}
      <div className="social-thread">
        {thread.replies.map(reply => (
          <SocialPostCard key={reply.id} post={reply} viewer={viewer} next={path} showReply={false} />
        ))}
      </div>
    </>
  )
}
