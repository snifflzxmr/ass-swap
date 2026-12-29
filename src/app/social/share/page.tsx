import { SocialComposer } from '@/components/social/composer'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { requireSocialUser } from '@/lib/social/gate'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { parseBazaarListingUrl, shareComposerText } from '@/lib/social/bazaar-listing'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/share', true)
}

export default async function SharePage({
  searchParams
}: {
  searchParams: Promise<{ url?: string; error?: string }>
}) {
  const params = await searchParams
  const parsed = parseBazaarListingUrl(params.url ?? '')
  const returnPath = parsed ? `/social/share?url=${encodeURIComponent(parsed.href)}` : '/social/share'
  await requireSocialUser(returnPath)
  const home = await socialHref('/social')
  const draft = parsed ? shareComposerText(parsed.href) : null

  return (
    <div className="social-panel">
      <h2>Share a Bazaar listing</h2>
      <SocialErrorBanner error={params.error || (params.url && !parsed ? 'Paste a Leprechaun Bazaar listing link.' : undefined)} />
      {draft ? <SocialComposer next={home} defaultBody={draft} /> : <p className="social-muted">Open Share to Social from a Bazaar listing.</p>}
    </div>
  )
}
