import Link from 'next/link'
import { XmrTicker } from '@/components/xmr-ticker'

export function PlainSiteHeader({ trailing }: { trailing?: React.ReactNode }) {
  return (
    <header className="plain-site-header site-masthead">
      <div className="plain-site-header-inner site-masthead-inner">
        <Link href="/" className="site-brand">
          <span className="site-brand-name footer-name">Leprechaun Swap</span>
        </Link>
        <div className="site-masthead-price">
          <XmrTicker />
        </div>
        <nav aria-label="Site" className="plain-site-nav site-masthead-pages">
          <Link href="/" className="site-masthead-tab">
            Swap
          </Link>
          <Link href="/bazaar" className="site-masthead-tab">
            Market
          </Link>
          {trailing ?? (
            <Link href="/" className="site-masthead-tab">
              Open the swap interface
            </Link>
          )}
        </nav>
      </div>
    </header>
  )
}
