import Image from 'next/image'
import { getTranslations } from 'next-intl/server'
import { CannabisLeaf } from '@/components/cannabis-leaf'
import { BuildStamp } from '@/components/footer/build-stamp'
import { SiteFooter } from '@/components/footer/footer-frame'
import { ScanGrades } from '@/components/footer/scan-grades'
import { InstallAppButton } from '@/components/install-app'
import { OnionSiteButton } from '@/components/onion-site'
import { TelegramSupportButton } from '@/components/telegram-support-button'
import { AppConfig, officialChannels } from '@/config'
import { MONERO_EXPLORER_OPEN_HINT, MONERO_EXPLORER_URL } from '@/lib/monero-explorer'
import { requestSiteHref } from '@/lib/site-href'
import { MONERO_NODE_LOGO_PNG } from '@/lib/monero-node'

function FooterCredit({ createdOn }: { createdOn: string }) {
  return (
    <div className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <span>Made with</span>
        <span className="text-red-600">❤️</span>
        <span>and</span>
        <a href="https://getmonero.org" target="_blank" rel="noopener noreferrer" className="inline-flex items-center">
          <Image src="/monero-symbol.png" alt="Monero" width={20} height={20} className="h-5 w-5" priority />
        </a>
      </span>

      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span className="text-[var(--ink-muted)]" aria-hidden="true">
          ·
        </span>
        <a
          href="https://thorchain.org"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
          aria-label="Powered by THORChain"
        >
        <span className="text-xs">Powered by</span>
        {/* Official THORChain lightning bolt logo */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 267.15 306.44"
          width="16"
          height="18"
          className="shrink-0"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="thor-gradient" y1="153.22" x2="267.15" y2="153.22" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#0cf" />
              <stop offset="1" stopColor="#3f9" />
            </linearGradient>
          </defs>
          <path fill="url(#thor-gradient)" d="M0,306.44l213.93-90.1-67.67-68.63ZM78.57,79.08l67.69,68.63L267.15,0Z" />
        </svg>
        <span className="text-xs font-medium">THORChain</span>
        </a>
      </span>

      <span className="footer-created inline-flex items-center gap-1.5 whitespace-nowrap">
        <span className="text-[var(--ink-muted)]" aria-hidden="true">
          ·
        </span>
        <span className="inline-flex items-center gap-1 text-xs">
          <span>{createdOn}</span>
          <CannabisLeaf className="footer-created-leaf h-5 w-5" />
        </span>
      </span>
    </div>
  )
}

export function FooterContent({ className, createdOn = 'Created on' }: { className?: string; createdOn?: string }) {
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="shrink-0 whitespace-nowrap">© ass-swap</span>
        <FooterCredit createdOn={createdOn} />
        <BuildStamp />
        <ScanGrades />
      </div>
    </div>
  )
}

export async function Footer({ node = false }: { node?: boolean } = {}) {
  const t = await getTranslations('footer')
  const menu = await getTranslations('menu')
  const href = {
    home: await requestSiteHref('/'),
    swap: await requestSiteHref('/swap'),
    track: await requestSiteHref('/track'),
    rescue: await requestSiteHref('/rescue'),
    pay: await requestSiteHref('/pay'),
    getPaid: await requestSiteHref('/get-paid'),
    paper: await requestSiteHref('/paper-wallet'),
    wallet: await requestSiteHref('/wallet'),
    tools: await requestSiteHref('/tools'),
    signals: await requestSiteHref('/signals'),
    monero: await requestSiteHref('/monero'),
    node: await requestSiteHref('/node'),
    time: await requestSiteHref('/time-machine'),
    nojs: await requestSiteHref('/nojs'),
    faq: await requestSiteHref('/faq'),
    how: await requestSiteHref('/#how'),
    guides: await requestSiteHref('/guides'),
    about: await requestSiteHref('/about'),
    leprechaun: await requestSiteHref('/leprechaun'),
    developers: await requestSiteHref('/developers'),
    quickstart: await requestSiteHref('/developers/quickstart'),
    api: await requestSiteHref('/developers/api'),
    mcp: await requestSiteHref('/developers/mcp'),
    privacy: await requestSiteHref('/privacy'),
    proof: await requestSiteHref('/privacy-proof'),
    verify: await requestSiteHref('/verify'),
    terms: await requestSiteHref('/terms'),
    contact: await requestSiteHref('/contact')
  }
  const columns = [
    {
      title: 'Product',
      links: [
        { href: href.home, label: 'Swap' },
        { href: href.swap, label: 'Pairs' },
        { href: href.track, label: menu('track') },
        { href: href.rescue, label: menu('rescue') },
        { href: href.pay, label: t('pay') },
        { href: href.getPaid, label: t('getPaid') },
        { href: href.paper, label: t('paperWallet') },
        { href: href.wallet, label: t('xmrWallet') },
        { href: href.tools, label: t('privacyTools') },
        { href: href.signals, label: 'Signals' },
        { href: href.monero, label: 'Monero' },
        { href: href.node, label: t('moneroNode') },
        { href: MONERO_EXPLORER_URL, label: t('explorer'), external: true },
        { href: href.time, label: 'Time machine' },
        { href: href.nojs, label: menu('noJs') },
        { href: href.faq, label: 'FAQ' }
      ]
    },
    {
      title: 'Learn',
      links: [
        { href: href.how, label: 'How it works' },
        { href: href.guides, label: 'Guides' },
        { href: href.about, label: 'About' },
        { href: href.leprechaun, label: 'The Ass' },
        { href: href.faq, label: 'FAQ' }
      ]
    },
    {
      title: 'Developers',
      links: [
        { href: href.developers, label: t('developers') },
        { href: '/embed', label: 'Embed' },
        { href: href.quickstart, label: 'Quickstart' },
        { href: href.api, label: 'REST API' },
        { href: href.mcp, label: 'MCP' },
        { href: '/AGENTS.md', label: 'AGENTS.md' },
        { href: '/llms.txt', label: 'llms.txt' }
      ]
    },
    {
      title: 'Legal',
      links: [
        { href: href.privacy, label: 'Privacy' },
        { href: href.proof, label: t('privacyProof') },
        { href: href.verify, label: menu('verify') },
        { href: href.terms, label: 'Terms' },
        { href: href.contact, label: 'Contact' }
      ]
    }
  ]
  const trademark = (
    <div className="flex max-w-3xl flex-col gap-1">
      <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">{t('torTrademark')}</p>
      <p className="monero-note text-[11px] leading-relaxed text-[var(--ink-muted)]">{t('moneroNote')}</p>
    </div>
  )
  return (
    <SiteFooter>
      <div className="footer-brand mx-auto flex w-full max-w-[1240px] items-center gap-3 px-4 pt-12">
        <Image
          src={node ? MONERO_NODE_LOGO_PNG : AppConfig.logo}
          alt={node ? 'Ass Node' : 'ass-swap'}
          width={1152}
          height={1152}
          priority
          className="size-[5.25rem] shrink-0 rounded-[12px] object-contain shadow-[0_12px_28px_-16px_rgba(0,0,0,0.55)]"
        />
      </div>
      <div className="footer-columns mx-auto grid w-full max-w-[1240px] grid-cols-2 gap-8 px-4 py-10 sm:grid-cols-2 md:py-12 lg:grid-cols-4">
        {columns.map(column => (
          <div key={column.title}>
            <h2 className="eyebrow">{column.title}</h2>
            <ul className="mt-3 space-y-2">
              {column.links.map(link => (
                <li key={column.title + link.href + link.label}>
                  {'external' in link && link.external ? (
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={MONERO_EXPLORER_OPEN_HINT}
                      className="text-sm text-[var(--ink-muted)] underline-offset-2 hover:underline"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <a href={link.href} className="text-sm text-[var(--ink-muted)] underline-offset-2 hover:underline">
                      {link.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="support-clear footer-credit mx-auto flex w-full max-w-[1240px] flex-col gap-3 border-t border-[var(--hairline)] px-4 py-4 pr-16 text-xs sm:flex-row sm:items-center sm:justify-between md:pr-4">
        <span className="shrink-0 whitespace-nowrap">© ass-swap</span>
        <div className="flex min-w-0 flex-col items-start gap-2 sm:items-end">
          <div className="flex flex-wrap items-center gap-3">
            <OnionSiteButton tone="footer" />
            <a href={href.nojs} className="underline-offset-2 hover:underline">
              {menu('noJs')}
            </a>
            {officialChannels.map(channel =>
              channel.name === 'Telegram' ? (
                <TelegramSupportButton key={channel.href} tone="footer" />
              ) : (
                <a
                  key={channel.href}
                  href={channel.href}
                  rel="noopener noreferrer"
                  target="_blank"
                  className="underline-offset-2 hover:underline"
                >
                  {channel.label}
                </a>
              )
            )}
            <InstallAppButton className="cursor-pointer underline-offset-2 hover:underline" />
            <FooterCredit createdOn={t('createdOn')} />
            <BuildStamp />
          </div>
          <ScanGrades align="end" />
        </div>
      </div>
      <div className="support-clear mx-auto w-full max-w-[1240px] px-4 pb-6 pr-16 md:pr-4">{trademark}</div>
    </SiteFooter>
  )
}
