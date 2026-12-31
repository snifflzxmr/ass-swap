import type { Metadata } from 'next'
import { PgpTools } from '@/components/tools/pgp-tools'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'PGP tools',
    description: 'Generate, encrypt, decrypt, sign, verify, and inspect OpenPGP keys in the browser. Private keys never leave the tab.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/pgp')}` }
}

export default function ToolsPgpPage() {
  return (
    <ToolkitShell title="PGP tools" intro="OpenPGP in this browser. Default keys use curve25519. For a high-stakes key, work offline on a machine you control.">
      <PgpTools />
    </ToolkitShell>
  )
}
