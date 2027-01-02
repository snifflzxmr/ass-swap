'use client'

import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { AnnouncementBanner } from '@/components/announcement-banner'
import { OnionSiteButton } from '@/components/onion-site'
import { GlobalMenuButton } from '@/components/global-menu/global-menu-button'
import { ThemeSwitchButton } from '@/components/header/theme-switch-button'
import { LanguageSwitchButton } from '@/components/header/language-switch-button'
import { TransactionHistoryButton } from '@/components/header/transaction-history-button'
import { useDialog } from '@/components/global-dialog'
import { GenericButton } from '@/components/generic-button'
import { ReplacementOrderWatcher } from '@/components/swap/replacement-order-watcher'
import { TelegramSupportButton } from '@/components/telegram-support-button'
import { XmrTicker } from '@/components/xmr-ticker'
import { logoHref } from '@/lib/onion'
import { useSiteHost, useSiteHref } from '@/components/site-host'
import { currentSiteSection } from '@/lib/site-nav'
import { MONERO_NODE_LOGO_PNG } from '@/lib/monero-node'
import { headerSectionLogo } from '@/lib/section-logos'

export function Header() {
  const t = useTranslations('header')
  const { openDialog } = useDialog()
  const pathname = usePathname()
  const site = useSiteHost()
  const current = currentSiteSection({ pathname, routingHost: site.routingHost, previewName: site.previewName })
  const homeHref = useSiteHref('/')
  const trackHref = useSiteHref('/track')
  const walletHref = useSiteHref('/wallet')
  const swap = current === 'swap'
  // Each section shows its own donkey logo in the top-left; Ass Node keeps its
  // dedicated logo, and the home page keeps the main ass-swap logo.
  const sectionLogo = current === 'node' ? null : headerSectionLogo({ pathname, routingHost: site.routingHost, previewName: site.previewName })

  return (
    <>
      <ReplacementOrderWatcher />
      <AnnouncementBanner />
      <header className="site-header site-masthead sticky inset-x-0 top-0 z-50">
        <div className="site-header-inner site-masthead-inner">
          <a href={logoHref()} className="site-brand">
            <Image
              src={current === 'wallet' ? '/ass-wallet/logo-256.png' : current === 'node' ? MONERO_NODE_LOGO_PNG : sectionLogo ? sectionLogo.src512 : '/logo-mark.png'}
              alt={current === 'wallet' ? 'Ass Wallet' : current === 'node' ? 'Ass Node' : sectionLogo ? sectionLogo.alt : 'ass-swap'}
              width={256}
              height={256}
              sizes="104px"
              quality={80}
              priority
              className="site-brand-mark"
            />
          </a>

          <div className="site-masthead-price">
            <XmrTicker />
          </div>

          <div className="site-masthead-end">
            <nav className="site-masthead-pages" aria-label={t('swap')}>
              <a href={homeHref} className="site-masthead-tab" aria-current={swap ? 'page' : undefined}>
                {t('swap')}
              </a>
              <a href={walletHref} className="site-masthead-tab" aria-current={current === 'wallet' ? 'page' : undefined}>
                {t('xmrWallet')}
              </a>
            </nav>

            <div className="site-nav site-masthead-tools">
              {/* Onion and theme stay in the header at every width. Language,
                  history, and wallet stay on the desktop bar and in the drawer. */}
              <span className="site-nav-onion">
                <OnionSiteButton tone="header" />
              </span>
              <span className="site-nav-theme">
                <ThemeSwitchButton />
              </span>
              <span className="site-nav-desktop">
                <LanguageSwitchButton />
              </span>
              <span className="site-nav-desktop">
                <TransactionHistoryButton />
              </span>
              <GenericButton
                size="medium"
                className="site-nav-link site-masthead-wallet site-nav-desktop"
                onClick={() => {
                  void import('@/components/wallet-sidebar/wallet-sidebar').then(({ WalletSidebar }) => openDialog(WalletSidebar, {}))
                }}
              >
                {t('wallet')}
              </GenericButton>
              <span className="support-header">
                <TelegramSupportButton tone="header" />
              </span>
              <GlobalMenuButton />
            </div>
          </div>
        </div>

        <nav className="site-masthead-scroll" aria-label={t('sections')}>
          <a href={homeHref} className="site-masthead-tab" aria-current={swap ? 'page' : undefined}>
            {t('swap')}
          </a>
          <a href={trackHref} className="site-masthead-tab" aria-current={current === 'track' ? 'page' : undefined}>
            {t('track')}
          </a>
          <a href={walletHref} className="site-masthead-tab" aria-current={current === 'wallet' ? 'page' : undefined}>
            {t('xmrWallet')}
          </a>
        </nav>
      </header>
    </>
  )
}
