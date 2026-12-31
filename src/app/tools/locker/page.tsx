import type { Metadata } from 'next'
import { FileLocker } from '@/components/tools/file-locker'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'File locker',
    description: 'Encrypt files in the browser with a passphrase or a PGP public key. Nothing is uploaded.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/locker')}` }
}

export default function ToolsLockerPage() {
  return (
    <ToolkitShell title="File locker" intro="Encrypt one or more files on this device. Passphrase archives use Argon2id and XChaCha20-Poly1305. Nothing is uploaded or stored.">
      <FileLocker />
    </ToolkitShell>
  )
}
