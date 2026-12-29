import { headers } from 'next/headers'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { PgpDecryptHelp } from '@/components/social/pgp-help'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { loadSocialChallenge } from '@/lib/social/pgp'
import { socialStore } from '@/lib/social/db'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/login/challenge', true)
}

export default async function LoginChallengePage({
  searchParams
}: {
  searchParams: Promise<{ id?: string; error?: string; next?: string }>
}) {
  await socialStore()
  const params = await searchParams
  const previewName = (await headers()).get('x-preview-subdomain')
  const challenge = params.id ? await loadSocialChallenge(params.id) : null
  const login = await socialHref('/social/login')
  const next = params.next ?? '/social'
  if (!challenge || challenge.purpose !== 'login') {
    return (
      <div className="social-panel">
        <h2>Challenge not found</h2>
        <p>
          <a href={login}>Start login again</a>
        </p>
      </div>
    )
  }
  return (
    <div className="social-panel">
      <h2>Prove you hold the private key</h2>
      <p className="social-muted">Fingerprint {challenge.fingerprint}. This challenge expires in 10 minutes and can be used once.</p>
      <SocialErrorBanner error={params.error} />
      <PgpDecryptHelp />
      <label className="social-block">
        Encrypted one-time code
        <textarea readOnly rows={10} className="font-mono text-xs" value={challenge.encrypted_challenge} />
      </label>
      <label className="social-block">
        Or clearsign this challenge
        <textarea readOnly rows={3} className="font-mono text-xs" value={challenge.challenge} />
      </label>
      <form action="/api/social/auth/login/finish" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <input type="hidden" name="challengeId" value={challenge.id} />
        <input type="hidden" name="next" value={next} />
        <label>
          Decrypted code or signed challenge
          <textarea name="proof" required rows={6} className="font-mono text-xs" />
        </label>
        <button type="submit">Verify and log in</button>
      </form>
    </div>
  )
}
