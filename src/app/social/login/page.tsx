import { headers } from 'next/headers'
import { HiddenPreview } from '@/components/social/hidden-preview'
import { SocialErrorBanner } from '@/components/social/error-banner'
import { socialHref } from '@/lib/social/href'
import { socialGenericMetadata } from '@/lib/social/metadata'
import { PasteInto } from '@/components/social/paste-into'

export const dynamic = 'force-dynamic'
export function generateMetadata() {
  return socialGenericMetadata('/social/login', true)
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const params = await searchParams
  const previewName = (await headers()).get('x-preview-subdomain')
  const register = await socialHref('/social/register')
  const next = params.next ?? ''
  return (
    <div className="social-panel">
      <h2>Log in with PGP</h2>
      <p className="social-muted">Enter your username or 40-character fingerprint. Decrypt the challenge offline, then paste the code.</p>
      <p className="social-muted">No PGP key yet? Create one in GnuPG or Kleopatra, then register with the public key. The private key stays on your machine.</p>
      <SocialErrorBanner error={params.error} />
      <form action="/api/social/auth/login/start" method="post" className="social-form">
        <HiddenPreview previewName={previewName} />
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <label>
          Username or fingerprint
          <input name="identity" required autoComplete="username" autoCapitalize="off" spellCheck={false} />
        </label>
        <PasteInto name="identity" />
        <button type="submit">Create challenge</button>
      </form>
      <p className="social-muted">
        Need an account? <a href={register}>Register</a>
      </p>
    </div>
  )
}
