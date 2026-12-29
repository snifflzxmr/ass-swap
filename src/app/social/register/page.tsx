import { headers } from 'next/headers'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/register', true)
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams
  const previewName = (await headers()).get('x-preview-subdomain')
  const login = await socialHref('/social/login')
  return (
    <div className="social-panel">
      <h2>Register with a PGP key</h2>
      <p className="social-muted">
        Pick a username and paste your armored public key. The site encrypts a one-time challenge to that key. You decrypt it offline and
        paste the code back. The account is created only after that proof.
      </p>
      <SocialErrorBanner error={params.error} />
      <form action="/api/social/auth/register/start" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          Username
          <input name="username" required minLength={3} maxLength={24} autoComplete="username" pattern="[a-z0-9_]{3,24}" />
        </label>
        <label>
          Armored PGP public key
          <textarea name="pgpPublicKey" required rows={10} className="font-mono text-xs" placeholder="-----BEGIN PGP PUBLIC KEY BLOCK-----" />
        </label>
        <button type="submit">Create challenge</button>
      </form>
      <p className="social-muted">
        Already registered? <a href={login}>Log in</a>
      </p>
    </div>
  )
}
