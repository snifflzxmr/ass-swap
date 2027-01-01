import type { Metadata } from 'next'
import { Footer } from '@/components/footer/footer'
import { Header } from '@/components/header/header'
import { XmrWalletApp } from '@/components/xmr-wallet/wallet-app'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Monero wallet',
    description: 'A non-custodial Monero wallet that runs in this browser. Keys stay on this device. No account.'
  }),
  alternates: { canonical: `${canonicalUrl('/wallet')}` }
}

export default function WalletPage() {
  return (
    <main className="bg-body min-h-screen">
      <Header />
      <div className="mx-auto w-full max-w-7xl px-4 py-6 pb-28">
        <XmrWalletApp />
      </div>
      <Footer />
    </main>
  )
}
