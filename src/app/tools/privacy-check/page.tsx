import type { Metadata } from 'next'
import { PrivacySelfCheck } from '@/components/tools/privacy-check'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Wallet privacy self-check',
    description: 'A client-side Monero wallet self-check. No keys, no account, nothing stored.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/privacy-check')}` }
}

export default function ToolsPrivacyCheckPage() {
  return (
    <ToolkitShell title="Wallet privacy self-check" intro="A short questionnaire about node, network, addresses, wallet software, KYC exposure, and backups. It scores the answers and lists fixes. Nothing is sent.">
      <PrivacySelfCheck />
    </ToolkitShell>
  )
}
