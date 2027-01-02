import type { Metadata } from 'next'
import { Footer } from '@/components/footer/footer'
import { Header } from '@/components/header/header'
import { XmrWalletApp } from '@/components/xmr-wallet/wallet-app'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

const base = buildPageMetadata({
    title: 'Ass Wallet',
    description: 'Ass Wallet: a non-custodial Monero wallet that runs in this browser. Keys stay on this device. No account.'
  })

const walletOgImage = {
  url: `${canonicalUrl('/og-ass-wallet.png')}`,
  width: 1200,
  height: 630,
  alt: 'Ass Wallet',
  type: 'image/png'
}

export const metadata: Metadata = {
  ...base,
  alternates: { canonical: `${canonicalUrl('/wallet')}` },
  openGraph: {
    ...base.openGraph,
    images: [walletOgImage]
  },
  twitter: {
    ...base.twitter,
    images: [walletOgImage]
  }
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
