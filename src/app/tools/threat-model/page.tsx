import type { Metadata } from 'next'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Threat model',
    description: 'What the remaining privacy tools protect against, and what they do not.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/threat-model')}` }
}

export default function ToolsThreatModelPage() {
  return (
    <ToolkitShell title="Threat model" intro="Plain language. These pages reduce some leaks. They do not make a compromised device safe.">
      <div className="text-txt-med-contrast space-y-4 text-sm leading-relaxed">
        <p>PGP runs in the tab. A new key uses curve25519. Private keys, passphrases, and messages stay in this browser. A malicious extension, a compromised browser, or a person watching the screen can still read secrets.</p>
        <p>The privacy guides are reading pages. They do not open a wallet and they do not ask for keys.</p>
        <p>None of these pages ask for a seed phrase or a private spend key. Anyone who does is not this site.</p>
      </div>
    </ToolkitShell>
  )
}
