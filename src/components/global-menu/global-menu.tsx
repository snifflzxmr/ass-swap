'use client'

import Image from 'next/image'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { cn } from '@/lib/utils'
import { useTranslations } from 'next-intl'
import { VisuallyHidden } from '@radix-ui/react-visually-hidden'
import { Dialog, DialogPortal } from '@/components/ui/dialog'
import { ThemeSwitchButton } from '@/components/header/theme-switch-button'
import { LanguageSwitchButton } from '@/components/header/language-switch-button'
import { OnionSiteButton } from '@/components/onion-site'
import { TelegramSupportButton } from '@/components/telegram-support-button'
import { TorOnionLogo } from '@/components/tor-onion-logo'
import { AppConfig, officialChannels } from '@/config'
import { MONERO_EXPLORER_OPEN_HINT, MONERO_EXPLORER_URL } from '@/lib/monero-explorer'
import { logoHref } from '@/lib/onion'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { useDialog } from '@/components/global-dialog'
import { useSiteHost } from '@/components/site-host'
import { siteHref } from '@/lib/site-hosts'
import { currentSiteSection } from '@/lib/site-nav'
import { sectionLogo } from '@/lib/section-logos'
import { lockPageScroll, unlockPageScroll } from '@/lib/scroll-lock'
import { MONERO_NODE_LOGO_PNG, MONERO_NODE_LOGO_WEBP } from '@/lib/monero-node'

const SOCIAL_ICONS: Record<string, string> = {
  [AppConfig.xUrl]: `<svg width="20" height="19" viewBox="0 0 20 19" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M15.8014 0H18.867L12.136 8.06273L20 19H13.8287L8.997 12.3535L3.46551 19H0.399867L7.53082 10.3764L0 0H6.32456L10.6898 6.07159L15.8014 0ZM14.7284 17.107H16.4279L5.43152 1.82288H3.60546L14.7284 17.107Z" fill="currentColor"/></svg>`
}

const SOCIAL_LINKS = officialChannels
  .filter(channel => channel.href !== AppConfig.telegramLink)
  .map(channel => ({
    label: channel.label,
    href: channel.href,
    icon: SOCIAL_ICONS[channel.href]
  }))

function RollingText({ text }: { text: string }) {
  return (
    <span className="overflow-hidden" aria-label={text}>
      {text.split('').map((char, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="inline-block whitespace-pre-wrap transition-transform duration-300 text-shadow-[0_1.5em_0_currentColor] group-hover:-translate-y-full"
          style={{ transitionDelay: `${i * 0.008}s` }}
        >
          {char}
        </span>
      ))}
    </span>
  )
}

interface TileProps {
  label: string
  subtitle?: string
  imageSrc: string
  imageFallback?: string
  imageAlt?: string
  framed?: boolean
  href: string
  current?: boolean
  onClick?: () => void
  delay: number
  external?: boolean
  torBadge?: boolean
  title?: string
}

function MenuSvg({ imageSrc, frame }: { imageSrc: string; frame: boolean }) {
  const className = cn('size-full', frame ? 'object-cover' : 'origin-center scale-125 object-contain')
  /* SVG marks stay unoptimized so the vectors are not resampled. */
  /* eslint-disable @next/next/no-img-element */
  if (!imageSrc.startsWith('/menu-') || !imageSrc.endsWith('.svg')) {
    return <img src={imageSrc} alt="" width={256} height={256} className={className} />
  }
  return (
    <>
      <img src={'/monero-menu' + imageSrc} alt="" width={256} height={256} className={cn(className, 'menu-icon-monero')} />
      <img src={imageSrc} alt="" width={256} height={256} loading="lazy" className={cn(className, 'menu-icon-other')} />
    </>
  )
  /* eslint-enable @next/next/no-img-element */
}

function MenuTile({ label, subtitle, imageSrc, imageFallback, imageAlt, framed, href, current, onClick, delay, external, torBadge, title }: TileProps) {
  const frame = Boolean(imageFallback || framed)
  const mark = imageFallback ? (
    <picture className={(imageSrc === MONERO_NODE_LOGO_WEBP || imageSrc === '/explorer/ass-explorer-logo-256.webp' || imageSrc.startsWith('/menu-logos/') || imageSrc.startsWith('/ass-wallet/')) ? 'block size-full' : undefined}>
      <source srcSet={imageSrc} type="image/webp" />
      <img src={imageFallback} alt={imageAlt ?? ''} width={512} height={512} className={(imageSrc === MONERO_NODE_LOGO_WEBP || imageSrc === '/explorer/ass-explorer-logo-256.webp' || imageSrc.startsWith('/menu-logos/') || imageSrc.startsWith('/ass-wallet/')) ? 'block size-full object-cover object-center' : 'size-full object-cover'} />
    </picture>
  ) : (
    <MenuSvg imageSrc={imageSrc} frame={frame} />
  )
  return (
    <a
      href={href}
      onClick={onClick}
      aria-current={current ? 'page' : undefined}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      title={title}
      style={{ animationDelay: `${delay}ms` }}
      className={cn(
        'menu-tile group flex items-center gap-3 rounded-2xl border border-menu-tile-border bg-menu-tile px-4 text-left',
        subtitle ? 'min-h-24 py-3' : 'h-24',
        'transition-[background-color,border-color,box-shadow,transform] duration-150',
        'hover:-translate-y-0.5 hover:border-menu-gold hover:bg-menu-tile-hover hover:shadow-[0_0_32px_-10px_var(--menu-glow)]',
        'focus-visible:border-menu-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--menu-gold)]',
        'md:h-52 md:flex-col md:items-stretch md:gap-0 md:px-4 md:pt-4 md:pb-4',
        current && 'border-menu-gold bg-menu-tile-hover'
      )}
    >
      <span className="min-w-0 flex-1 md:flex-none">
        <span className="flex items-center gap-2">
          <span className="line-clamp-2 text-base leading-tight font-medium text-white md:text-lg">{label}</span>
          {torBadge ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/25 bg-black/25 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white/85 uppercase">
              <TorOnionLogo className="h-3 w-auto" />
              Tor
            </span>
          ) : null}
        </span>
        {subtitle ? <span className="mt-1 line-clamp-2 block text-xs leading-snug font-normal text-white/70">{subtitle}</span> : null}
      </span>
      <span className="flex size-16 shrink-0 items-center justify-center md:size-auto md:min-h-0 md:w-full md:flex-1">
        <span className={cn('size-16 md:size-24', frame && 'overflow-hidden rounded-xl')}>{mark}</span>
      </span>
    </a>
  )
}

interface SendMemoMenuProps {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
}

export function GlobalMenu({ isOpen, onOpenChange }: SendMemoMenuProps) {
  const t = useTranslations('menu')
  const header = useTranslations('header')
  const home = useTranslations('home')
  const footer = useTranslations('footer')
  const onion = useTranslations('onion')
  const host = useSiteHost()
  const pathname = usePathname()
  const { openDialog } = useDialog()
  const hrefFor = (path: string) => siteHref(path, host)
  const current = currentSiteSection({ pathname, routingHost: host.routingHost, previewName: host.previewName })
  const seenPath = useRef(pathname)

  const closeMenu = () => onOpenChange(false)

  useEffect(() => {
    if (seenPath.current !== pathname) {
      seenPath.current = pathname
      if (isOpen) onOpenChange(false)
    }
  }, [pathname, isOpen, onOpenChange])

  useEffect(() => {
    if (!isOpen) return
    lockPageScroll()
    const onResize = () => {
      if (window.innerWidth >= 640) onOpenChange(false)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      unlockPageScroll()
    }
  }, [isOpen, onOpenChange])

  const tiles: TileProps[] = [
    { label: t('swap'), imageSrc: sectionLogo('swap').src, imageFallback: sectionLogo('swap').src512, imageAlt: sectionLogo('swap').alt, framed: true, href: hrefFor('/'), current: current === 'swap', onClick: closeMenu, delay: 40 },
    { label: t('pay'), imageSrc: sectionLogo('pay').src, imageFallback: sectionLogo('pay').src512, imageAlt: sectionLogo('pay').alt, framed: true, href: hrefFor('/pay'), current: current === 'pay', onClick: closeMenu, delay: 52 },
    { label: t('getPaid'), imageSrc: sectionLogo('getPaid').src, imageFallback: sectionLogo('getPaid').src512, imageAlt: sectionLogo('getPaid').alt, framed: true, href: hrefFor('/get-paid'), current: current === 'get-paid', onClick: closeMenu, delay: 54 },
    { label: t('track'), imageSrc: sectionLogo('track').src, imageFallback: sectionLogo('track').src512, imageAlt: sectionLogo('track').alt, framed: true, href: hrefFor('/track'), current: current === 'track', onClick: closeMenu, delay: 56 },
    { label: t('node'), imageSrc: MONERO_NODE_LOGO_WEBP, imageFallback: MONERO_NODE_LOGO_PNG, href: hrefFor('/node'), framed: true, current: current === 'node', onClick: closeMenu, delay: 60 },
    {
      label: t('explorer'),
      imageSrc: '/explorer/ass-explorer-logo-256.webp', imageFallback: '/explorer/ass-explorer-logo-256.png', imageAlt: 'Ass Explorer logo', framed: true,
      href: MONERO_EXPLORER_URL,
      onClick: closeMenu,
      delay: 62,
      external: true,
      torBadge: true,
      title: onion('open') || MONERO_EXPLORER_OPEN_HINT
    },
    { label: t('status'), imageSrc: sectionLogo('status').src, imageFallback: sectionLogo('status').src512, imageAlt: sectionLogo('status').alt, framed: true, href: hrefFor('/status'), current: current === 'status', onClick: closeMenu, delay: 64 },
    { label: t('guides'), imageSrc: sectionLogo('guides').src, imageFallback: sectionLogo('guides').src512, imageAlt: sectionLogo('guides').alt, framed: true, href: hrefFor('/guides'), current: current === 'guides', onClick: closeMenu, delay: 68 },
    { label: t('pools'), imageSrc: sectionLogo('pools').src, imageFallback: sectionLogo('pools').src512, imageAlt: sectionLogo('pools').alt, framed: true, href: hrefFor('/pools'), current: current === 'pools', onClick: closeMenu, delay: 72 },
    { label: t('paperWallet'), imageSrc: sectionLogo('paperWallet').src, imageFallback: sectionLogo('paperWallet').src512, imageAlt: sectionLogo('paperWallet').alt, framed: true, href: hrefFor('/paper-wallet'), current: current === 'paper', onClick: closeMenu, delay: 76 },
    { label: t('xmrWallet'), imageSrc: '/ass-wallet/logo-256.webp', imageFallback: '/ass-wallet/logo-256.png', imageAlt: 'Ass Wallet logo', framed: true, href: hrefFor('/wallet'), current: current === 'wallet', onClick: closeMenu, delay: 77 },
    { label: t('privacyTools'), imageSrc: sectionLogo('privacyTools').src, imageFallback: sectionLogo('privacyTools').src512, imageAlt: sectionLogo('privacyTools').alt, framed: true, href: hrefFor('/tools'), current: current === 'tools', onClick: closeMenu, delay: 78 },
    { label: t('signals'), imageSrc: sectionLogo('signals').src, imageFallback: sectionLogo('signals').src512, imageAlt: sectionLogo('signals').alt, framed: true, href: hrefFor('/signals'), current: current === 'signals', onClick: closeMenu, delay: 80 },
    { label: t('timeMachine'), imageSrc: sectionLogo('timeMachine').src, imageFallback: sectionLogo('timeMachine').src512, imageAlt: sectionLogo('timeMachine').alt, framed: true, href: hrefFor('/time-machine'), current: current === 'time-machine', onClick: closeMenu, delay: 84 },
    { label: t('rescue'), imageSrc: sectionLogo('rescue').src, imageFallback: sectionLogo('rescue').src512, imageAlt: sectionLogo('rescue').alt, framed: true, href: hrefFor('/rescue'), current: current === 'rescue', onClick: closeMenu, delay: 88 },
    { label: t('verify'), imageSrc: sectionLogo('verify').src, imageFallback: sectionLogo('verify').src512, imageAlt: sectionLogo('verify').alt, framed: true, href: hrefFor('/verify'), current: current === 'verify', onClick: closeMenu, delay: 92 },
    { label: footer('developers'), imageSrc: sectionLogo('developers').src, imageFallback: sectionLogo('developers').src512, imageAlt: sectionLogo('developers').alt, framed: true, href: hrefFor('/developers'), current: current === 'developers', onClick: closeMenu, delay: 96 },
    { label: 'Embed', imageSrc: sectionLogo('embed').src, imageFallback: sectionLogo('embed').src512, imageAlt: sectionLogo('embed').alt, framed: true, href: hrefFor('/embed'), onClick: closeMenu, delay: 98 },
    { label: t('monero'), imageSrc: sectionLogo('monero').src, imageFallback: sectionLogo('monero').src512, imageAlt: sectionLogo('monero').alt, framed: true, href: hrefFor('/monero'), onClick: closeMenu, delay: 100 },
    { label: t('noJs'), imageSrc: sectionLogo('noJs').src, imageFallback: sectionLogo('noJs').src512, imageAlt: sectionLogo('noJs').alt, framed: true, href: hrefFor('/nojs'), onClick: closeMenu, delay: 104 },
    { label: t('pairs'), imageSrc: sectionLogo('pairs').src, imageFallback: sectionLogo('pairs').src512, imageAlt: sectionLogo('pairs').alt, framed: true, href: hrefFor('/swap'), onClick: closeMenu, delay: 108 },
    { label: home('aboutEyebrow'), imageSrc: '/about-tile-ass.webp', imageFallback: '/about-tile-ass.png', href: hrefFor('/leprechaun'), onClick: closeMenu, delay: 112 },
    { label: t('faq'), imageSrc: sectionLogo('faq').src, imageFallback: sectionLogo('faq').src512, imageAlt: sectionLogo('faq').alt, framed: true, href: hrefFor('/faq'), onClick: closeMenu, delay: 116 },
    { label: footer('privacyProof'), imageSrc: sectionLogo('privacyProof').src, imageFallback: sectionLogo('privacyProof').src512, imageAlt: sectionLogo('privacyProof').alt, framed: true, href: hrefFor('/privacy-proof'), onClick: closeMenu, delay: 120 }
  ]

  const legal = [
    { href: hrefFor('/privacy'), label: 'Privacy' },
    { href: hrefFor('/terms'), label: 'Terms' },
    { href: hrefFor('/contact'), label: 'Contact' }
  ]

  const openHistory = () => {
    closeMenu()
    void import('@/components/header/transaction-history-dialog').then(({ TransactionHistoryDialog }) => {
      openDialog(TransactionHistoryDialog, {})
    })
  }

  const openWallet = () => {
    closeMenu()
    void import('@/components/wallet-sidebar/wallet-sidebar').then(({ WalletSidebar }) => openDialog(WalletSidebar, {}))
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogPrimitive.Content
          id="site-nav-drawer"
          className={cn(
            'bg-menu-canvas fixed inset-0 z-50 overflow-y-auto overscroll-contain text-white subpixel-antialiased',
            'data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
            'duration-200'
          )}
          onClick={event => {
            const target = event.target
            if (target instanceof Element && target.closest('a')) closeMenu()
          }}
        >
          <VisuallyHidden>
            <DialogPrimitive.Title>Navigation Menu</DialogPrimitive.Title>
          </VisuallyHidden>

          <div className="flex min-h-full flex-col">
            <div className="menu-header fixed top-0 left-0 z-10 flex w-full items-center justify-between gap-4">
              <a
                href={logoHref()}
                className="flex items-center gap-2.5 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--menu-gold)]"
                aria-label={current === 'node' ? 'Ass Node' : 'ass-swap'}
              >
                {current === 'node' ? (
                  <Image
                    src="/node/ass-node-logo-256.png"
                    alt=""
                    width={256}
                    height={256}
                    sizes="104px"
                    priority
                    className="site-brand-mark"
                  />
                ) : (
                  <Image
                    src={AppConfig.logo}
                    alt=""
                    width={1152}
                    height={1152}
                    sizes="(min-width: 62rem) 132px, 84px"
                    priority
                    className="w-menu-logo"
                  />
                )}
              </a>

              <div className="flex items-center gap-2.5">
                <a
                  href={hrefFor('/')}
                  onClick={closeMenu}
                  className="group menu-launch bg-green-default h-menu-launch desktop:px-6 desktop:py-5 flex items-center gap-2.5 rounded-full border border-black p-3.75 text-base font-medium text-black transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <RollingText text={t('launchApp')} />
                  <span className="desktop:flex relative hidden size-4.25 shrink-0 items-center justify-center overflow-hidden rounded-full border border-black transition-all duration-300 group-hover:scale-150 group-hover:bg-black">
                    <span aria-hidden="true" className="inline-flex size-full items-center justify-center fill-current transition-transform duration-300 group-hover:translate-x-full group-hover:-translate-y-full [&>svg]:size-full">
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18">
                        <path d="M11.945 11.055c0 .26-.14.4-.395.405l-.32.01c-.27.01-.41-.13-.405-.396L10.85 7.7l-.04-.02-4.505 4.506c-.185.185-.385.185-.57 0l-.29-.29c-.185-.185-.18-.38.005-.566l4.505-4.505-.02-.04-3.37.03C6.3 6.82 6.16 6.68 6.17 6.41l.005-.325c.01-.26.15-.39.405-.395l5.365.005z" />
                      </svg>
                    </span>
                    <span aria-hidden="true" className="absolute inset-0 inline-flex size-full -translate-x-full translate-y-full items-center justify-center fill-white transition-transform duration-300 group-hover:translate-x-0 group-hover:translate-y-0 [&>svg]:size-full">
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18">
                        <path d="M11.945 11.055c0 .26-.14.4-.395.405l-.32.01c-.27.01-.41-.13-.405-.396L10.85 7.7l-.04-.02-4.505 4.506c-.185.185-.385.185-.57 0l-.29-.29c-.185-.185-.18-.38.005-.566l4.505-4.505-.02-.04-3.37.03C6.3 6.82 6.16 6.68 6.17 6.41l.005-.325c.01-.26.15-.39.405-.395l5.365.005z" />
                      </svg>
                    </span>
                  </span>
                </a>
                <DialogPrimitive.Close
                  className="group size-menu-close desktop:bg-white relative cursor-pointer rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  aria-label="Close"
                >
                  {['rotate-45', '-rotate-45'].map(rotation => (
                    <span
                      key={rotation}
                      aria-hidden="true"
                      className={cn(
                        'desktop:bg-black desktop:h-0.75 absolute top-1/2 left-1/2 h-0.5 w-5.5 origin-center -translate-x-1/2 rounded-full bg-white',
                        'transition-all duration-300 ease-[cubic-bezier(0.65,0,0.35,1)]',
                        'group-hover:rotate-0',
                        rotation
                      )}
                    />
                  ))}
                </DialogPrimitive.Close>
              </div>
            </div>

            <div className="flex flex-1 flex-col pt-28 min-[62rem]:pt-[186px]">
            <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-6 px-4 py-6 md:px-8 lg:flex-row lg:items-center">
              <nav aria-label="Navigation Menu" className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {tiles.map(tile => (
                  <MenuTile key={`${tile.href}-${tile.label}`} {...tile} />
                ))}
              </nav>

              <aside className="flex w-full flex-col gap-4 rounded-3xl border border-white/10 bg-black/25 p-4 lg:w-64 lg:shrink-0">
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={openHistory}
                    className="inline-flex min-h-11 items-center rounded-xl border border-white/10 bg-black/20 px-3 text-left text-base font-medium text-white hover:border-menu-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--menu-gold)]"
                  >
                    {header('history')}
                  </button>
                  <button
                    type="button"
                    onClick={openWallet}
                    className="inline-flex min-h-11 items-center rounded-xl border border-white/10 bg-black/20 px-3 text-left text-base font-medium text-white hover:border-menu-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--menu-gold)]"
                  >
                    {header('wallet')}
                  </button>
                </div>
                <OnionSiteButton tone="menu" beforeOpen={closeMenu} />
                <div className="flex flex-wrap items-center gap-2">
                  <ThemeSwitchButton tone="onDark" />
                  <LanguageSwitchButton />
                </div>
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-medium text-white/70">{t('socials')}</span>
                  <TelegramSupportButton tone="menu" />
                  <ul>
                    {SOCIAL_LINKS.map(link => (
                      <li key={link.label}>
                        <a
                          href={link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center gap-3 text-base font-medium text-white/80 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--menu-gold)]"
                        >
                          <span className="inline-flex size-5 items-center justify-center [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: link.icon }} />
                          {link.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
                <ul className="flex flex-wrap gap-x-4 gap-y-2">
                  {legal.map(link => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        onClick={closeMenu}
                        className="inline-flex min-h-11 items-center text-sm text-white/70 underline-offset-2 hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--menu-gold)]"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </aside>
            </div>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}
