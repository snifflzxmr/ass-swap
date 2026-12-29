import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Footer } from '@/components/footer/footer'
import { Header } from '@/components/header/header'
import { LiveTracker } from '@/components/track/live-tracker'
import { canonicalUrl } from '@/lib/site-hosts'
import { requestSiteHref } from '@/lib/site-href'
import { previewStateFromQuery } from '@/lib/swap-progress'

export const metadata: Metadata = {
  title: 'Track a swap',
  description: 'Paste a transaction hash or private order id and follow every stage. The link is the record. Nothing is stored.',
  alternates: { canonical: `${canonicalUrl('/track')}` }
}

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const rescue = await requestSiteHref('/rescue')
  const preview = previewStateFromQuery((await searchParams).preview)
  return (
    <main className="bg-body min-h-screen">
      <noscript>
        <div role="status" className="border-b border-[var(--gold-edge)] bg-[var(--lawrence)] px-4 py-3 text-center text-sm text-[var(--leah)]">
          <p>JavaScript is turned off, so this tracker cannot run.</p>
          <p className="mt-1">
            <a className="font-semibold text-[var(--eyebrow)] underline underline-offset-2" href="/nojs/status">
              Track a hash without JavaScript
            </a>
          </p>
        </div>
      </noscript>
      <Header />
      <div className="mx-auto w-full max-w-2xl px-4 py-8 pb-28">
        <h1 className="text-txt-high-contrast text-3xl font-bold">Track a swap</h1>
        <p className="text-txt-med-contrast mt-3 text-sm leading-relaxed">
          Paste the inbound transaction hash or a private order id. This page polls this site for observation, confirmations, the swap, the outbound, and any refund. The URL is the share. Nothing is written down.
        </p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <a className="text-green-contrast underline underline-offset-2" href="/nojs/status">
            Track a hash without JavaScript
          </a>
          <a className="text-green-contrast underline underline-offset-2" href={rescue}>
            Diagnose a stuck swap
          </a>
        </p>
        <div className="mt-6">
          <Suspense>
            <LiveTracker preview={preview} />
          </Suspense>
        </div>
      </div>
      <Footer />
    </main>
  )
}
