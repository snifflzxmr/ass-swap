import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Footer } from '@/components/footer/footer'
import { Header } from '@/components/header/header'
import { LiveTracker } from '@/components/track/live-tracker'
import { canonicalUrl } from '@/lib/site-hosts'
import { previewStateFromQuery } from '@/lib/swap-progress'

type Props = { params: Promise<{ hash: string }>; searchParams: Promise<{ preview?: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { hash } = await params
  const decoded = decodeURIComponent(hash)
  return {
    title: 'Swap progress',
    description: 'Live swap stages for one inbound transaction or private order.',
    alternates: { canonical: canonicalUrl(`/track/${encodeURIComponent(decoded)}`) },
    robots: { index: false, follow: true }
  }
}

export default async function TrackHashPage({ params, searchParams }: Props) {
  const { hash } = await params
  const decoded = decodeURIComponent(hash)
  const preview = previewStateFromQuery((await searchParams).preview)
  return (
    <main className="bg-body min-h-screen">
      <noscript>
        <div role="status" className="border-b border-[var(--gold-edge)] bg-[var(--lawrence)] px-4 py-3 text-center text-sm text-[var(--leah)]">
          <p>JavaScript is turned off, so live updates cannot run.</p>
          <p className="mt-1">
            <a className="font-semibold text-[var(--eyebrow)] underline underline-offset-2" href={`/nojs/status?hash=${encodeURIComponent(decoded)}`}>
              Open this hash without JavaScript
            </a>
          </p>
        </div>
      </noscript>
      <Header />
      <div className="mx-auto w-full max-w-2xl px-4 py-8 pb-28">
        <h1 className="text-txt-high-contrast text-3xl font-bold">Swap progress</h1>
        <p className="mt-2 text-sm">
          <a className="text-green-contrast underline underline-offset-2" href={`/nojs/status?hash=${encodeURIComponent(decoded)}`}>
            Open this hash without JavaScript
          </a>
        </p>
        <div className="mt-6">
          <Suspense>
            <LiveTracker hash={decoded} preview={preview} />
          </Suspense>
        </div>
      </div>
      <Footer />
    </main>
  )
}
