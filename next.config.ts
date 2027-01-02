import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'
import { PRIMARY_HOST, SUBDOMAIN_ROUTES } from '@/config'
import { resolveBuildIdentity, serverActionKey } from '@/lib/build-identity'
import { onionOrigin } from '@/lib/onion'
import { baselineSecurityHeaders } from '@/lib/security-headers'

// Commit and source date are fixed for a given commit. A wall-clock timestamp
// here would make every rebuild's server output differ. The server-action key
// is derived from the commit so the id embedded in the client bundle can match
// a rebuild. It is not listed in next.config env, which would ship it to the browser.
const buildIdentity = resolveBuildIdentity()
if (buildIdentity.sourceDateEpoch != null && process.env.SOURCE_DATE_EPOCH == null) {
  process.env.SOURCE_DATE_EPOCH = String(buildIdentity.sourceDateEpoch)
}
process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY = serverActionKey(buildIdentity.commit)

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')
const onion = onionOrigin()
const discoveryLinks = [
  '</.well-known/ard.json>; rel="ard"; type="application/json"',
  '</.well-known/mcp/server-card.json>; rel="mcp-server-card"; type="application/json"',
  '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
  '</openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"',
  '</auth.md>; rel="service-doc"; type="text/markdown"',
  '</llms.txt>; rel="alternate"; type="text/markdown"',
  '</.well-known/agent-skills/index.json>; rel="describedby"; type="application/json"'
].join(', ')

const nextConfig: NextConfig = {
  output: 'standalone',
  // The signed canary is read from public/canary.txt when the proof page and
  // its markdown twin render. Trace that file into every server bundle.
  outputFileTracingIncludes: {
    '/*': ['./public/canary.txt']
  },
  poweredByHeader: false,
  serverExternalPackages: ['sharp'],
  transpilePackages: ['monero-ts'],
  // monero-ts still require()s Node builtins. The browser wallet never uses
  // them: keys stay in IndexedDB. Turbopack needs an explicit browser alias.
  turbopack: {
    resolveAlias: {
      fs: { browser: './src/lib/xmr-wallet/empty-node.ts' },
      path: { browser: './src/lib/xmr-wallet/empty-node.ts' },
      child_process: { browser: './src/lib/xmr-wallet/empty-node.ts' }
    }
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        child_process: false
      }
    }
    return config
  },
  // Next blocks dev assets when the browser host is not localhost. Local checks use 127.0.0.1.
  allowedDevOrigins: ['127.0.0.1'],
  // Stable path under /_next/static. A random id would change every build.
  generateBuildId: async () => buildIdentity.buildId,
  // deploymentId is intentionally unset. Vercel sets NEXT_DEPLOYMENT_ID and
  // refuses a config value that disagrees with it. See the /verify page.
  env: {
    LEPRECHAUN_BUILD_TIME: buildIdentity.sourceDate ?? '',
    VERCEL_GIT_COMMIT_SHA: buildIdentity.commit ?? '',
    VERCEL_GIT_COMMIT_REF: buildIdentity.ref ?? ''
  },
  async headers() {
    return [
      {
        source: '/',
        headers: [
          {
            key: 'Link',
            value: discoveryLinks
          }
        ]
      },
      {
        source: '/build-manifest.json',
        headers: [{ key: 'Cache-Control', value: 'no-cache' }]
      },
      {
        source: '/networks/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }]
      },
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Signal',
            value: 'search=yes, ai-input=yes, ai-train=yes'
          },
          ...baselineSecurityHeaders()
        ]
      },
      // The swap UI must not be framed. /widget and /embed are the embeds and are excluded.
      // Content-Security-Policy is set per request in src/proxy.ts. A static
      // copy here would be enforced as well, and the nonce policy could not
      // replace it.
      {
        source: '/((?!widget$|embed$).*)',
        headers: [{ key: 'X-Frame-Options', value: 'DENY' }]
      },
      // Tor Browser reads Onion-Location and offers its own onion prompt.
      // :path* is filled from the request, so /faq points at the onion /faq.
      // The homepage rule is last: an empty match would otherwise leave ":path*" in the value.
      {
        source: '/:path*',
        headers: [
          {
            key: 'Onion-Location',
            value: `${onion}/:path*`
          }
        ]
      },
      {
        source: '/',
        headers: [
          {
            key: 'Onion-Location',
            value: `${onion}/`
          }
        ]
      }
    ]
  },
  // Predictable aliases for the developer resources, so a name-based guess
  // ("/docs", "/api-docs") lands on the documentation instead of a 404.
  async redirects() {
    const apexHost = [{ type: 'host' as const, value: 'ass-swap.io' }]
    const socialHost = [{ type: 'host' as const, value: 'social.ass-swap.io' }]
    const marketHost = [{ type: 'host' as const, value: 'market.ass-swap.io' }]
    return [
      { source: '/ass-paid', destination: '/get-paid', permanent: false },
      { source: '/ass-paid.md', destination: '/get-paid.md', permanent: false },
      { source: '/nojs/ass-paid', destination: '/nojs/get-paid', permanent: false },
      // Retired Social and Bazaar hosts and paths go to the swap homepage.
      // Onion requests keep a relative / so the Tor mirror stays on its own homepage.
      { source: '/', has: socialHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      { source: '/:path*', has: socialHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      { source: '/', has: marketHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      { source: '/:path*', has: marketHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      { source: '/social', has: apexHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      { source: '/social.md', has: apexHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      { source: '/social/:path*', has: apexHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      { source: '/bazaar', has: apexHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      { source: '/bazaar.md', has: apexHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      { source: '/bazaar/:path*', has: apexHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      { source: '/social', destination: '/', permanent: true },
      { source: '/social.md', destination: '/', permanent: true },
      { source: '/social/:path*', destination: '/', permanent: true },
      { source: '/bazaar', destination: '/', permanent: true },
      { source: '/bazaar.md', destination: '/', permanent: true },
      { source: '/bazaar/:path*', destination: '/', permanent: true },
      { source: '/api/social', destination: '/', permanent: true },
      { source: '/api/social/:path*', destination: '/', permanent: true },
      { source: '/api/bazaar', destination: '/', permanent: true },
      { source: '/api/bazaar/:path*', destination: '/', permanent: true },
      { source: '/api/xmrpay', destination: '/', permanent: true },
      { source: '/api/xmrpay/:path*', destination: '/', permanent: true },
      // NIP-05 forbids redirects on /.well-known/nostr.json. Every other apex
      // path still canonicalizes to www, including /api and /_next which the
      // proxy matcher does not see. Section paths skip www and land on their host.
      ...SUBDOMAIN_ROUTES.flatMap(({ host, path }) => [
        { source: path, has: apexHost, destination: `https://${host}/`, permanent: true },
        { source: `${path}/:nested*`, has: apexHost, destination: `https://${host}/:nested*`, permanent: true }
      ]),
      { source: '/', has: apexHost, destination: `https://${PRIMARY_HOST}/`, permanent: true },
      {
        source: '/:path((?!\\.well-known/nostr\\.json$).*)',
        has: apexHost,
        destination: `https://${PRIMARY_HOST}/:path`,
        permanent: true
      }
      // Developer aliases (/docs, /quickstart, …) are handled in src/proxy.ts
      // so they land on the public developers-host path instead of looping
      // through /developers/quickstart.
    ]
  },
  // Subdomain path mapping lives in src/proxy.ts so nested routes, preview
  // overrides, and query strings stay in one place.
}

export default withNextIntl(nextConfig)
