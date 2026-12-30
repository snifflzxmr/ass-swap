import type { Metadata } from 'next'
import { TxChecker } from '@/components/tools/tx-checker'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Monero tx proof checker',
    description: 'Check a Monero payment with a transaction key or an OutProof/InProof. The tx key and address stay in the browser.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/check')}` }
}

export default function ToolsCheckPage() {
  return (
    <ToolkitShell
      title="Tx proof checker"
      intro="Paste a transaction id, the recipient address, and either the transaction key or a payment proof. The browser does the cryptography. This site fetches only the public transaction."
    >
      <TxChecker />
    </ToolkitShell>
  )
}
