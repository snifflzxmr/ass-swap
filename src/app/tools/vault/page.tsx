import type { Metadata } from 'next'
import { VaultDashboard } from '@/components/tools/vault-dashboard'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Vault dashboard',
    description: 'Session-only health check for locker files. Nothing is stored.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/vault')}` }
}

export default function ToolsVaultPage() {
  return (
    <ToolkitShell title="Vault dashboard" intro="Inspect locker files in this tab. Header health does not need the passphrase. Unlocking checks every chunk and the final hash.">
      <VaultDashboard />
    </ToolkitShell>
  )
}
