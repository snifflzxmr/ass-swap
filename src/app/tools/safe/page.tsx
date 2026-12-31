import type { Metadata } from 'next'
import { PersonalVault } from '@/components/tools/personal-vault'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Personal vault',
    description: 'Keep notes, files, and your own crypto secrets in an encrypted vault. Optional distributed storage publishes ciphertext only.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/safe')}` }
}

export default function ToolsSafePage() {
  return (
    <ToolkitShell title="Personal vault" intro="A portable encrypted vault for your own files and secrets. This site never asks for a seed. Use this only for your own safekeeping.">
      <PersonalVault />
    </ToolkitShell>
  )
}
