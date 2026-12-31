import type { Metadata } from 'next'
import { PgpTools } from '@/components/tools/pgp-tools'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'PGP tools',
    description: 'Generate, import, encrypt, decrypt, sign, and verify OpenPGP keys in the browser. Private keys never leave the tab.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/pgp')}` }
}

export default function ToolsPgpPage() {
  return (
    <ToolkitShell title="PGP tools" intro="Create or import a key, then encrypt, decrypt, sign, or verify a message. New keys use curve25519. The work happens in this browser.">
      <PgpTools />
    </ToolkitShell>
  )
}
