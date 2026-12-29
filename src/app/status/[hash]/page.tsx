import type { Metadata } from 'next'
import { StatusResult } from '@/components/status/status-result'
import { canonicalUrl } from '@/lib/site-hosts'
import { buildPageMetadata } from '@/lib/page-metadata'
import { lookupSwapStatus, parseNetwork } from '@/lib/swap-status'

export const dynamic = 'force-dynamic'

type StatusHashPageProps = {
  params: Promise<{ hash: string }>
  searchParams: Promise<{ network?: string; secret?: string }>
}

export async function generateMetadata({ params }: StatusHashPageProps): Promise<Metadata> {
  const { hash } = await params
  const decoded = decodeURIComponent(hash)
  const title = 'Swap status'
  const description = 'See whether a swap is pending, confirming, completed, refunded, or failed.'
  const canonical = canonicalUrl(`/status/${encodeURIComponent(decoded)}`)
  const metadata = buildPageMetadata({ title, description })
  return {
    ...metadata,
    alternates: { canonical },
    robots: { index: false, follow: true },
    openGraph: { ...metadata.openGraph, url: canonical }
  }
}

export default async function StatusHashPage({ params, searchParams }: StatusHashPageProps) {
  const { hash } = await params
  const query = await searchParams
  const decoded = decodeURIComponent(hash)
  const lookup = await lookupSwapStatus(decoded, parseNetwork(query.network), query.secret)
  return <StatusResult lookup={lookup} hash={decoded} network={query.network} secret={query.secret} />
}
