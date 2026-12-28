import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { currentUser } from '@/lib/social/auth'
import { socialHref } from '@/lib/social/href'

export const dynamic = 'force-dynamic'

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await currentUser()
  if (!user) redirect(await socialHref('/social/login'))
  const params = await searchParams
  const previewName = (await headers()).get('x-preview-subdomain')
  return (
    <div className="social-panel">
      <h2>Profile settings</h2>
      <SocialErrorBanner error={params.error} />
      <form action="/api/social/bio" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          Bio
          <textarea name="bio" maxLength={280} rows={4} defaultValue={user.bio} />
        </label>
        <button type="submit">Save bio</button>
      </form>
    </div>
  )
}
