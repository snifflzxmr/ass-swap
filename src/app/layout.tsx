import type { Metadata } from 'next'
import { DM_Sans, Fraunces, Noto_Sans_Runic } from 'next/font/google'
import { ThemeProvider } from 'next-themes'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { Toaster } from '@/components/ui/sonner'
import { WebMcpTools } from '@/components/webmcp-tools'
import { ChatwootWidget } from '@/components/chatwoot-widget'
import { TelegramSupportDock } from '@/components/telegram-support-button'
import { SwapWatchGate } from '@/components/swap/swap-watch-gate'
import { FallingLeaves } from '@/components/falling-leaves'
import { FallingMushrooms } from '@/components/falling-mushrooms'
import { InstallPrompt, PwaRegister } from '@/components/install-app'
import { ReactQueryProvider } from '@/components/react-query/react-query-provider'
import { ForgetRetiredStorage } from '@/components/forget-retired-storage'
import { WalletStoreHydration } from '@/components/wallet-store-hydration'
import { ReferralCapture } from '@/components/referral-capture'
import { AppConfig, officialChannels } from '@/config'
import { SiteHostProvider } from '@/components/site-host'
import { visitorHostname } from '@/lib/onion'
import { canonicalUrl, effectiveRoutingHost } from '@/lib/site-hosts'
import { OnionDialogHost } from '@/components/onion-site'
import { GlobalDialog } from '@/components/global-dialog'
import { cookies, headers } from 'next/headers'
import { NonceScript } from '@/components/nonce-script'
import { ThemeCookieSync } from '@/components/theme-cookie-sync'
import { jsonForInlineScript } from '@/lib/json-script'
import { themeInitScript } from '@/lib/theme-init'
import { parseThemePreference, THEME_COOKIE } from '@/lib/theme-preference'
import { WIDGET_THEME_STORAGE_KEY } from '@/app/widget/theme'
import { torInitScript } from '@/lib/tor-context'
import { getLangDir, type Locale } from '@/i18n/config'
import { clientMessagesForPath } from '@/i18n/client-messages'
import './globals.css'
import './swap-instrument.css'

export const metadata: Metadata = {
  metadataBase: new URL(AppConfig.baseUrl),
  title: AppConfig.title,
  icons: {
    icon: [
      { url: AppConfig.favicon, sizes: '48x48', type: 'image/x-icon' },
      { url: '/icon.png', sizes: '512x512', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' }
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }]
  },
  appleWebApp: {
    capable: true,
    title: AppConfig.appName,
    statusBarStyle: 'black-translucent'
  },
  themeColor: '#06110d',
  openGraph: {
    title: AppConfig.title,
    description: AppConfig.description,
    url: AppConfig.baseUrl,
    siteName: AppConfig.appName,
    images: [
      {
        url: `${AppConfig.baseUrl}/og-image.png`,
        width: 1200,
        height: 630,
        alt: AppConfig.appName,
        type: 'image/png'
      }
    ],
    type: 'website',
    locale: 'en_US'
  },
  twitter: {
    card: 'summary_large_image',
    title: AppConfig.title,
    description: AppConfig.description,
    site: AppConfig.xHandle,
    creator: AppConfig.xHandle,
    images: [
      {
        url: `${AppConfig.baseUrl}/og-image.png`,
        width: 1200,
        height: 630,
        alt: AppConfig.appName,
        type: 'image/png'
      }
    ]
  },
  verification: {
    google: 'MWABJkMWVW-TIfLuXops2ZuVAYv71PSmQ6Iz6IGvu08'
  }
}

// JSON-LD structured data so search engines and AI agents can parse the
// site's identity programmatically.
const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${AppConfig.baseUrl}/#organization`,
      name: AppConfig.appName,
      url: AppConfig.baseUrl,
      logo: `${AppConfig.baseUrl}/logo.png`,
      sameAs: officialChannels.map(channel => channel.href),
      contactPoint: {
        '@type': 'ContactPoint',
        email: AppConfig.supportEmail,
        contactType: 'customer support'
      }
    },
    {
      '@type': 'WebSite',
      '@id': `${AppConfig.baseUrl}/#website`,
      name: AppConfig.appName,
      url: AppConfig.baseUrl,
      publisher: { '@id': `${AppConfig.baseUrl}/#organization` }
    },
    {
      '@type': 'WebApplication',
      '@id': `${AppConfig.baseUrl}/#webapplication`,
      name: AppConfig.appName,
      url: AppConfig.baseUrl,
      description: AppConfig.description,
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript',
      image: `${AppConfig.baseUrl}/og-image.png`,
      isPartOf: { '@id': `${AppConfig.baseUrl}/#website` },
      sameAs: officialChannels.map(channel => channel.href),
      subjectOf: { '@id': `${canonicalUrl('/developers')}#webpage` },
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD'
      },
      publisher: { '@id': `${AppConfig.baseUrl}/#organization` }
    }
  ]
}

const dmSans = DM_Sans({
  variable: '--font-dm',
  display: 'swap',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700']
})

// Display serif, self-hosted by next/font (no runtime request to a font host).
const fraunces = Fraunces({
  variable: '--font-fraunces',
  display: 'swap',
  subsets: ['latin'],
  weight: ['500', '600', '700']
})

const notoRunic = Noto_Sans_Runic({
  variable: '--font-runic',
  display: 'swap',
  weight: '400',
  subsets: ['runic'],
  preload: false
})

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // headers() opts the tree into dynamic rendering, which a per-request nonce requires.
  const [locale, messages, headerList, cookieStore] = await Promise.all([getLocale(), getMessages(), headers(), cookies()])
  const nonce = headerList.get('x-nonce') ?? undefined
  // Cookie holds only the theme name. Used here so the first paint matches the
  // choice made on another *.leprechaunswap.io host. Not logged.
  const themeClass = parseThemePreference(cookieStore.get(THEME_COOKIE)?.value)
  const pathname = headerList.get('x-pathname') ?? ''
  const clientMessages = clientMessagesForPath(pathname, messages as Record<string, unknown>)
  const runic = locale === 'en-Runr'
  const routing = effectiveRoutingHost({
    hostHeader: headerList.get('host'),
    forwardedHostHeader: headerList.get('x-forwarded-host'),
    onionHeader: headerList.get('x-leprechaun-onion')
  })
  const siteHost = {
    requestHost:
      visitorHostname(headerList.get('host'), headerList.get('x-forwarded-host'), headerList.get('x-leprechaun-onion')) ||
      routing.requestHost,
    routingHost: headerList.get('x-routing-host') || routing.routingHost,
    previewName: headerList.get('x-preview-subdomain') || routing.previewName
  }
  const socialPage =
    pathname === '/social' ||
    pathname.startsWith('/social/') ||
    siteHost.routingHost === 'social.leprechaunswap.io' ||
    siteHost.previewName === 'social'
  const widgetPage = pathname === '/widget' || pathname.startsWith('/widget/')

  return (
    <html lang={locale as Locale} dir={getLangDir(locale as Locale)} data-brand={AppConfig.id} className={themeClass ?? undefined} suppressHydrationWarning>
      <head>
        <NonceScript id="theme-init" html={themeInitScript} />
        <NonceScript id="onion-host" html={torInitScript} />
        <NonceScript id="reveal-ready" html={`document.documentElement.classList.add('reveal-ready')`} />
      </head>
      <body className={`${dmSans.variable} ${fraunces.variable} ${runic ? notoRunic.variable : ''} bg-body font-sans antialiased`}>
        {/* Agent discovery links; React hoists them into <head>. */}
        <link rel="mcp-server-card" type="application/mcp-server-card+json" href="/.well-known/mcp/server-card.json" />
        <link rel="ai-catalog" type="application/json" href="/.well-known/ai-catalog.json" />
        <link rel="ard" type="application/json" href="/.well-known/ard.json" />
        <link rel="alternate" type="text/markdown" title="llms.txt" href="/llms.txt" />
        <NonceScript type="application/ld+json" html={jsonForInlineScript(structuredData)} />
        <WebMcpTools />
        <WalletStoreHydration />
        <ForgetRetiredStorage />
        <ReferralCapture />
        <ReactQueryProvider>
          <SiteHostProvider value={siteHost}>
          <NextIntlClientProvider locale={locale} messages={clientMessages}>
            <ThemeProvider nonce={nonce} attribute="class" defaultTheme="dark" enableSystem={false} themes={['dark', 'plasma', 'tor', 'monero', 'cannabis', 'psilocybin']} storageKey={widgetPage ? WIDGET_THEME_STORAGE_KEY : 'theme'}>
              <ThemeCookieSync />
              <FallingLeaves />
              <FallingMushrooms />
              {children}
              {/* One host for every route. The menu, wallet, and history buttons
                  only update a store; without this they click and nothing opens. */}
              <GlobalDialog />
              <OnionDialogHost />
              <PwaRegister />
              <InstallPrompt />
              <ChatwootWidget />
              {socialPage ? null : <TelegramSupportDock />}
              <SwapWatchGate />
            </ThemeProvider>
          </NextIntlClientProvider>
          </SiteHostProvider>
        </ReactQueryProvider>
        <Toaster />
      </body>
    </html>
  )
}
