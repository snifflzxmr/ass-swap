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
import { subdomainRouteByHost } from '@/lib/site-hosts'

function isBazaarPath(pathname: string | null, routingHost: string): boolean {
  if (subdomainRouteByHost(routingHost)?.path === '/bazaar') return true
  return pathname === '/bazaar' || Boolean(pathname?.startsWith('/bazaar/'))
}

export function Header() {
  const t = useTranslations('header')
  const { openDialog } = useDialog()
  const pathname = usePathname()
  const site = useSiteHost()
  const bazaar = isBazaarPath(pathname, site.routingHost)
  const current = currentSiteSection({ pathname, routingHost: site.routingHost, previewName: site.previewName })
  const homeHref = useSiteHref('/')
  const marketHref = useSiteHref('/bazaar')
  const socialHref = useSiteHref('/social')
  const trackHref = useSiteHref('/track')
  const swap = current === 'swap'

  return (
    <>
      <ReplacementOrderWatcher />
      <AnnouncementBanner />
      <header className="site-header site-masthead sticky inset-x-0 top-0 z-50">
        <div className="site-header-inner site-masthead-inner">
          <a href={bazaar ? marketHref : logoHref()} className="site-brand">
            {bazaar ? (
              <Image
                src="/bazaar-logo.png"
                alt="Leprechaun Bazaar"
                width={512}
                height={512}
                sizes="68px"
                quality={80}
                priority
                className="site-brand-mark is-bazaar"
              />
            ) : (
              <>
                {/* The file is the full poster (mascot plus wordmark, 1152×1712).
                    The bar shows the top square — the mascot — so the face matches
                    the control size. The name sits beside it as text. */}
                <Image
                  src="/logo-mark.png"
                  alt="Leprechaun Swap"
                  width={256}
                  height={256}
                  sizes="52px"
                  quality={80}
                  priority
                  className="site-brand-mark"
                />
                <span className="site-brand-name footer-name">Leprechaun Swap</span>
              </>
            )}
          </a>

          <div className="site-masthead-price">
            <XmrTicker />
          </div>

          <div className="site-masthead-end">
            <nav className="site-masthead-pages" aria-label={t('swap')}>
              <a href={homeHref} className="site-masthead-tab" aria-current={swap ? 'page' : undefined}>
                {t('swap')}
              </a>
              <a href={marketHref} className="site-masthead-tab" aria-current={bazaar ? 'page' : undefined}>
                {t('market')}
              </a>
              <a href={socialHref} className="site-masthead-tab" aria-current={current === 'social' ? 'page' : undefined}>
                {t('social')}
              </a>
            </nav>

            <div className="site-nav site-masthead-tools">
              {/* Onion stays in the header. Theme, language, history, and wallet
                  stay on the desktop bar and move into the drawer on a phone. */}
              <span className="site-nav-onion">
                <OnionSiteButton tone="header" />
              </span>
              <span className="site-nav-extra">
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
          <a href={marketHref} className="site-masthead-tab" aria-current={bazaar ? 'page' : undefined}>
            {t('market')}
          </a>
          <a href={socialHref} className="site-masthead-tab" aria-current={current === 'social' ? 'page' : undefined}>
            {t('social')}
          </a>
          <a href={trackHref} className="site-masthead-tab" aria-current={current === 'track' ? 'page' : undefined}>
            {t('track')}
          </a>
        </nav>
      </header>
    </>
  )
}
