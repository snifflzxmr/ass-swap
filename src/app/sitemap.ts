import type { MetadataRoute } from 'next'
import { AppConfig } from '@/config'
import { canonicalUrl } from '@/lib/site-hosts'
import { GUIDES, guidePath } from '@/lib/guides'
import { PAIR_PAGES, pairPath } from '@/lib/pair-pages'
import { SIGNAL_ASSET_IDS, signalAsset } from '@/lib/signals/asset'
import { signalFeedPaths } from '@/lib/signals/rss'

const paths = ['', '/about', '/contact', '/faq', '/guides', '/leprechaun', '/monero', '/node', '/nojs', '/paper-wallet', '/wallet', '/pay', '/get-paid', '/pools', '/privacy-proof', '/rescue', '/signals', '/signals/all', '/signals/btc', '/status', '/swap', '/time-machine', '/tools', '/tools/guides', '/tools/pgp', '/tools/threat-model', '/track', '/verify'] as const

export default function sitemap(): MetadataRoute.Sitemap {
  const core = paths.map(path => ({
    url: path ? canonicalUrl(path) : AppConfig.baseUrl,
    lastModified: new Date(),
    changeFrequency: path === '/monero' || path === '/node' ? ('hourly' as const) : path === '' ? ('daily' as const) : path === '/swap' || path.startsWith('/swap') ? ('weekly' as const) : ('monthly' as const),
    priority: path === '' ? 1 : path === '/faq' || path === '/swap' ? 0.7 : 0.5
  }))
  const coins = SIGNAL_ASSET_IDS.filter(id => id !== 'xmr' && id !== 'btc').map(id => ({
    url: canonicalUrl(signalAsset(id).pagePath),
    lastModified: new Date(),
    changeFrequency: 'daily' as const,
    priority: 0.5
  }))

  const feeds = [signalFeedPaths('all'), ...SIGNAL_ASSET_IDS.map(id => signalFeedPaths(id))].flatMap(paths => [
    {
      url: canonicalUrl(paths.rss),
      lastModified: new Date(),
      changeFrequency: 'daily' as const,
      priority: 0.4
    },
    {
      url: canonicalUrl(paths.atom),
      lastModified: new Date(),
      changeFrequency: 'daily' as const,
      priority: 0.3
    }
  ])

  const guides = GUIDES.map(page => ({
    url: canonicalUrl(guidePath(page)),
    lastModified: new Date(),
    changeFrequency: 'monthly' as const,
    priority: 0.6
  }))

  const pairs = PAIR_PAGES.map(page => ({
    url: `${AppConfig.baseUrl}${pairPath(page)}`,
    lastModified: new Date(),
    changeFrequency: 'weekly' as const,
    priority: 0.6
  }))

  return [...core, ...coins, ...feeds, ...pairs, ...guides]
}
