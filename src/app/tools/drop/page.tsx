import type { Metadata } from 'next'
import { FileDrop } from '@/components/tools/file-drop'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Encrypted file drop',
    description: 'Send a file browser-to-browser. The key stays in the link fragment. This site stores nothing.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/drop')}` }
}

export default function ToolsDropPage() {
  return (
    <ToolkitShell title="Encrypted file drop" intro="The file moves directly between browsers. A holder must keep the page open, or reopen the drop archive with the link to seed again.">
      <FileDrop />
    </ToolkitShell>
  )
}
