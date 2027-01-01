import type { Metadata } from 'next'
import { Footer } from '@/components/footer/footer'
import { Header } from '@/components/header/header'
import { AtomicPoc } from '@/components/atomic/atomic-poc'
import { AppConfig } from '@/config'
import { buildPageMetadata } from '@/lib/page-metadata'

const title = 'Atomic swaps'
const description =
  'Exploratory BasicSwap atomic-swap interface for Leprechaun Swap. Public order book, offer and bid screens, and the eight-step on-chain settlement. Proof of concept: no coins move.'

export const metadata: Metadata = {
  ...buildPageMetadata({ title, description }),
  alternates: { canonical: `${AppConfig.baseUrl}/atomic` },
  robots: { index: false, follow: false }
}

export default function AtomicPage() {
  return (
    <main lang="en" className="bg-body min-h-screen">
      <Header />
      <AtomicPoc />
      <Footer />
    </main>
  )
}
