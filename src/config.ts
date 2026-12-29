import { ProviderName } from '@tcswap/helpers'

// Fixed brand config for the Leprechaun Swap fork of swap.thorchain.
// baseUrl is the canonical public origin for crawlers, Open Graph, and
// schema. The logo is a relative home link (see logoHref) so a click stays
// on the host that served the page, including the Tor onion mirror.
// Token/price loading is fixed by the env vars in .env.production.example,
// not by this file.

export const AppConfig = {
  id: 'leprechaun',
  appName: 'Leprechaun Swap',
  title: 'Leprechaun Swap – Magical Native Swaps',
  description: 'Swap native BTC, ETH, SOL and more. No account. No KYC. Your keys.',
  baseUrl: 'https://www.leprechaunswap.io',
  providers: [ProviderName.THORCHAIN, ProviderName.MAYACHAIN],
  // Loaded by next.config, which cannot resolve the app path alias, so this stays a string here.
  privateProvider: 'KYCRIP' as ProviderName,
  favicon: '/favicon.ico',
  logo: '/logo.png',
  affiliateLink: '',
  privacyPolicyLink: '/privacy',
  tosLink: '/terms',
  supportEmail: 'snifflz@leprechaunswap.io',
  xHandle: '@LeprechaunSwap',
  xUrl: 'https://x.com/LeprechaunSwap',
  telegramLink: 'https://t.me/leprechaunswap'
}

// Public profiles linked from the footer, menu, contact page, and schema.org sameAs.
export const officialChannels = [
  { name: 'X', label: AppConfig.xHandle, href: AppConfig.xUrl, text: AppConfig.xHandle },
  { name: 'Telegram', label: 'Telegram', href: AppConfig.telegramLink, text: AppConfig.telegramLink }
] as const

export const PRIMARY_HOST = 'www.leprechaunswap.io'

// Standalone tools and products on their own production hosts. The swap UI,
// pair pages, legal/about pages, /nojs, and /widget stay on PRIMARY_HOST.
// Preview, localhost, and the onion mirror keep the path-based URLs.
export const SUBDOMAIN_ROUTES = [
  { name: 'market', path: '/bazaar', host: 'market.leprechaunswap.io' },
  { name: 'social', path: '/social', host: 'social.leprechaunswap.io' },
  { name: 'pay', path: '/pay', host: 'pay.leprechaunswap.io' },
  { name: 'paper', path: '/paper-wallet', host: 'paper.leprechaunswap.io' },
  { name: 'signals', path: '/signals', host: 'signals.leprechaunswap.io' },
  { name: 'node', path: '/node', host: 'node.leprechaunswap.io' },
  { name: 'status', path: '/status', host: 'status.leprechaunswap.io' },
  { name: 'developers', path: '/developers', host: 'developers.leprechaunswap.io' },
  { name: 'guides', path: '/guides', host: 'guides.leprechaunswap.io' },
  { name: 'pools', path: '/pools', host: 'pools.leprechaunswap.io' },
  { name: 'time-machine', path: '/time-machine', host: 'time-machine.leprechaunswap.io' },
  { name: 'track', path: '/track', host: 'track.leprechaunswap.io' },
  { name: 'rescue', path: '/rescue', host: 'rescue.leprechaunswap.io' },
  { name: 'verify', path: '/verify', host: 'verify.leprechaunswap.io' }
] as const
