import type { Metadata } from 'next'
import { Footer } from '@/components/footer/footer'
import { Header } from '@/components/header/header'
import { PgpTools } from '@/components/tools/pgp-tools'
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
    <main className="bg-body min-h-screen">
      <Header />
      <div className="mx-auto w-full max-w-3xl px-4 py-8 pb-28">
        <p className="eyebrow">No account</p>
        <h1 className="text-txt-high-contrast mt-2 text-3xl font-bold">PGP tools</h1>
        <p className="text-txt-med-contrast mt-3 text-sm leading-relaxed">
          Create or import a key, then encrypt, decrypt, sign, or verify a message. New keys use curve25519. The work happens in this browser.
        </p>
        <div className="mt-6">
          <PgpTools />
        </div>
      </div>
      <Footer />
    </main>
  )
}
