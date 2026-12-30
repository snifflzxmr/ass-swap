import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { SUBDOMAIN_ROUTES } from '../src/config.ts'
import { proxy } from '../src/proxy.ts'
import {
  canonicalUrl,
  canonicalUrlForHost,
  developerAliasTarget,
  isSocialCheckoutPath,
  previewOverrideAllowed,
  publicPathFor,
  redirectTargetFor,
  retiredBazaarChatTarget,
  rewritePathFor,
  siteHref
} from '../src/lib/site-hosts.ts'
import { visitorHostname } from '../src/lib/onion.ts'

function request(url: string, headers: Record<string, string> = {}) {
  const parsed = new URL(url)
  return new NextRequest(url, { headers: { host: parsed.host, ...headers } })
}

test('canonical section URLs use the matching subdomain root and nested path', () => {
  assert.equal(canonicalUrl('/bazaar'), 'https://market.leprechaunswap.io/')
  assert.equal(canonicalUrl('/bazaar/listing/lst_abc'), 'https://market.leprechaunswap.io/listing/lst_abc')
  assert.equal(canonicalUrl('/social'), 'https://social.leprechaunswap.io/')
  assert.equal(canonicalUrl('/social/u/snifflz'), 'https://social.leprechaunswap.io/u/snifflz')
  assert.equal(canonicalUrl('/pay'), 'https://pay.leprechaunswap.io/')
  assert.equal(canonicalUrl('/signals/btc'), 'https://signals.leprechaunswap.io/btc')
  assert.equal(canonicalUrl('/developers.md'), 'https://developers.leprechaunswap.io/index.md')
  assert.equal(canonicalUrl('/developers/llms.txt'), 'https://www.leprechaunswap.io/developers/llms.txt')
  assert.equal(canonicalUrl('/faq'), 'https://www.leprechaunswap.io/faq')
  assert.equal(canonicalUrl('/nojs'), 'https://www.leprechaunswap.io/nojs')
  assert.equal(canonicalUrl('/widget'), 'https://www.leprechaunswap.io/widget')
})

test('www section paths permanently redirect and keep the query string', async () => {
  const bazaar = await proxy(request('https://www.leprechaunswap.io/bazaar/listing/lst_abc?ref=1'))
  assert.equal(bazaar.status, 308)
  assert.equal(bazaar.headers.get('location'), 'https://market.leprechaunswap.io/listing/lst_abc?ref=1')

  const social = await proxy(request('https://www.leprechaunswap.io/social/u/snifflz'))
  assert.equal(social.status, 308)
  assert.equal(social.headers.get('location'), 'https://social.leprechaunswap.io/u/snifflz')

  const pay = await proxy(request('https://www.leprechaunswap.io/pay?utm=1'))
  assert.equal(pay.status, 308)
  assert.equal(pay.headers.get('location'), 'https://pay.leprechaunswap.io/?utm=1')

  const faq = await proxy(request('https://www.leprechaunswap.io/faq'))
  assert.equal(faq.headers.get('location'), null)
})

test('a section host rewrites nested paths onto the internal route', async () => {
  assert.equal(rewritePathFor('market.leprechaunswap.io', '/'), '/bazaar')
  assert.equal(rewritePathFor('market.leprechaunswap.io', '/listing/lst_abc'), '/bazaar/listing/lst_abc')
  assert.equal(rewritePathFor('social.leprechaunswap.io', '/'), '/social')
  assert.equal(rewritePathFor('social.leprechaunswap.io', '/u/snifflz'), '/social/u/snifflz')
  assert.equal(rewritePathFor('signals.leprechaunswap.io', '/btc/feed.xml'), '/signals/btc/feed.xml')
  assert.equal(rewritePathFor('market.leprechaunswap.io', '/llms.txt'), null)

  const home = await proxy(request('https://market.leprechaunswap.io/', { host: 'market.leprechaunswap.io' }))
  assert.equal(home.headers.get('location'), null)
  assert.match(home.headers.get('content-security-policy') ?? '', /nonce-/)
  assert.match(home.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/)

  const legacy = await proxy(request('https://market.leprechaunswap.io/bazaar/sell', { host: 'market.leprechaunswap.io' }))
  assert.equal(legacy.status, 308)
  assert.equal(legacy.headers.get('location'), 'https://market.leprechaunswap.io/sell')
})

test('preview, localhost, and onion keep path-based routes unless the preview override is set', async () => {
  const preview = await proxy(request('https://leprechaun-swap-git-main.vercel.app/bazaar'))
  assert.equal(preview.headers.get('location'), null)

  const local = await proxy(request('http://localhost:3000/pay'))
  assert.equal(local.headers.get('location'), null)

  assert.equal(previewOverrideAllowed('www.leprechaunswap.io', 'preview'), false)
  assert.equal(previewOverrideAllowed('leprechaun-swap-git-main.vercel.app', 'production'), false)
  assert.equal(previewOverrideAllowed('leprechaun-swap-git-main.vercel.app', 'preview'), true)

  const overridden = await proxy(
    request('https://leprechaun-swap-git-main.vercel.app/?__subdomain=market', {
      host: 'leprechaun-swap-git-main.vercel.app'
    })
  )
  assert.equal(overridden.headers.get('location'), null)

  const previewRedirect = await proxy(
    request('https://leprechaun-swap-git-main.vercel.app/bazaar/sell?x=1&__subdomain=market', {
      host: 'leprechaun-swap-git-main.vercel.app'
    })
  )
  assert.equal(previewRedirect.status, 308)
  assert.match(previewRedirect.headers.get('location') ?? '', /\/sell\?/)
  assert.match(previewRedirect.headers.get('location') ?? '', /__subdomain=market/)
})

test('site hrefs stay on the current host in preview and jump hosts in production', () => {
  const market = SUBDOMAIN_ROUTES.find(route => route.name === 'market')
  assert.ok(market)
  assert.equal(publicPathFor('/bazaar/login', market), '/login')
  assert.equal(
    siteHref('/bazaar', { requestHost: 'www.leprechaunswap.io', routingHost: 'www.leprechaunswap.io', previewName: null }),
    'https://market.leprechaunswap.io/'
  )
  assert.equal(siteHref('/bazaar', { requestHost: 'localhost', routingHost: 'localhost', previewName: null }), '/bazaar')
  assert.equal(
    siteHref('/faq', { requestHost: 'market.leprechaunswap.io', routingHost: 'market.leprechaunswap.io', previewName: null }),
    'https://www.leprechaunswap.io/faq'
  )
})

test('developer aliases do not loop with the developers host or preview override', async () => {
  assert.equal(
    developerAliasTarget({
      requestHost: 'localhost',
      routingHost: 'developers.leprechaunswap.io',
      previewName: 'developers',
      pathname: '/quickstart',
      search: '?__subdomain=developers'
    }),
    null
  )
  assert.equal(rewritePathFor('developers.leprechaunswap.io', '/quickstart'), '/developers/quickstart')

  const preview = await proxy(
    request('https://leprechaun-swap-git-main.vercel.app/quickstart?__subdomain=developers', {
      host: 'leprechaun-swap-git-main.vercel.app'
    })
  )
  assert.equal(preview.headers.get('location'), null)

  const docs = await proxy(
    request('https://leprechaun-swap-git-main.vercel.app/docs?__subdomain=developers', {
      host: 'leprechaun-swap-git-main.vercel.app'
    })
  )
  assert.equal(docs.status, 308)
  assert.match(docs.headers.get('location') ?? '', /\/\?__subdomain=developers/)

  const local = await proxy(request('http://localhost:3000/docs'))
  assert.equal(local.status, 308)
  assert.equal(local.headers.get('location'), 'http://localhost:3000/developers')

  const production = await proxy(request('https://developers.leprechaunswap.io/docs', { host: 'developers.leprechaunswap.io' }))
  assert.equal(production.status, 308)
  assert.equal(production.headers.get('location'), 'https://developers.leprechaunswap.io/')
})

test('status and pay hrefs keep preview query parameters', () => {
  const preview = { requestHost: 'localhost', routingHost: 'status.leprechaunswap.io', previewName: 'status' }
  assert.equal(siteHref('/status/ABC?network=maya', preview), '/ABC?network=maya&__subdomain=status')
  assert.equal(
    siteHref('/pay', { requestHost: 'pay.leprechaunswap.io', routingHost: 'pay.leprechaunswap.io', previewName: null }),
    '/'
  )
  assert.equal(siteHref('/pay', { requestHost: 'localhost', routingHost: 'localhost', previewName: null }), '/pay')
  assert.equal(
    siteHref('/pay', { requestHost: 'localhost', routingHost: 'pay.leprechaunswap.io', previewName: 'pay' }),
    '/?__subdomain=pay'
  )
})

test('retired Bazaar chat URLs redirect to the Bazaar home', async () => {
  assert.equal(
    retiredBazaarChatTarget({
      requestHost: 'market.leprechaunswap.io',
      routingHost: 'market.leprechaunswap.io',
      previewName: null,
      pathname: '/chat'
    }),
    'https://market.leprechaunswap.io/'
  )
  assert.equal(
    retiredBazaarChatTarget({
      requestHost: 'www.leprechaunswap.io',
      routingHost: 'www.leprechaunswap.io',
      previewName: null,
      pathname: '/bazaar/chat'
    }),
    'https://market.leprechaunswap.io/'
  )
  assert.equal(
    retiredBazaarChatTarget({
      requestHost: 'localhost',
      routingHost: 'localhost',
      previewName: null,
      pathname: '/bazaar/chat'
    }),
    '/bazaar'
  )

  const market = await proxy(request('https://market.leprechaunswap.io/chat', { host: 'market.leprechaunswap.io' }))
  assert.equal(market.status, 308)
  assert.equal(market.headers.get('location'), 'https://market.leprechaunswap.io/')

  const local = await proxy(request('http://localhost:3000/bazaar/chat'))
  assert.equal(local.status, 308)
  assert.equal(local.headers.get('location'), 'http://localhost:3000/bazaar')
})

test('X-Leprechaun-Onion keeps section paths on the mirror when Vercel overwrites forwarded host', async () => {
  const onion = 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion'
  const sections = ['/bazaar', '/social', '/pay', '/node']
  for (const path of sections) {
    const marked = await proxy(
      request(`https://www.leprechaunswap.io${path}`, {
        host: 'www.leprechaunswap.io',
        'x-forwarded-host': 'www.leprechaunswap.io',
        'x-leprechaun-onion': '1'
      })
    )
    assert.equal(marked.status === 308, false, path)
    assert.equal(marked.headers.get('location'), null, path)
  }

  const spoofClearnet = await proxy(request('https://www.leprechaunswap.io/social'))
  assert.equal(spoofClearnet.status, 308)
  assert.equal(spoofClearnet.headers.get('location'), 'https://social.leprechaunswap.io/')

  assert.equal(
    siteHref('/social', { requestHost: onion, routingHost: onion, previewName: null }),
    '/social'
  )
  assert.equal(canonicalUrlForHost('/social', onion), `http://${onion}/social`)
  assert.equal(canonicalUrlForHost('/bazaar', onion), `http://${onion}/bazaar`)
  assert.equal(
    visitorHostname('www.leprechaunswap.io', 'www.leprechaunswap.io', '1'),
    onion
  )
})

test('an onion visitor stays on path routes even when the mirror forwards a clearnet Host', async () => {
  const onion = 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion'
  const sections = ['/bazaar', '/social', '/pay', '/paper-wallet', '/signals', '/node', '/status', '/developers', '/guides', '/pools', '/time-machine', '/track', '/rescue', '/verify']
  for (const path of sections) {
    const direct = await proxy(request(`http://${onion}${path}`, { host: onion }))
    assert.equal(direct.headers.get('location'), null, path)
    const forwarded = await proxy(
      request(`https://www.leprechaunswap.io${path}`, {
        host: 'www.leprechaunswap.io',
        'x-forwarded-host': onion
      })
    )
    assert.equal(forwarded.status === 308, false, path)
    assert.equal(forwarded.headers.get('location'), null, path)
  }

  const www = await proxy(request('https://www.leprechaunswap.io/social'))
  assert.equal(www.status, 308)
  assert.equal(www.headers.get('location'), 'https://social.leprechaunswap.io/')

  assert.equal(
    siteHref('/social', { requestHost: onion, routingHost: onion, previewName: null }),
    '/social'
  )
  assert.equal(
    siteHref('/bazaar', { requestHost: onion, routingHost: onion, previewName: null }),
    '/bazaar'
  )
})

test('social checkout stays on the social host and onion path', async () => {
  assert.equal(isSocialCheckoutPath('/pay/pay_abc123'), true)
  assert.equal(isSocialCheckoutPath('/pay/pay_abc123.md'), true)
  assert.equal(isSocialCheckoutPath('/pay'), false)
  assert.equal(isSocialCheckoutPath('/pay/invoice'), false)
  assert.equal(rewritePathFor('social.leprechaunswap.io', '/pay/pay_abc123'), '/social/pay/pay_abc123')
  assert.equal(
    siteHref('/social/pay/pay_abc123', {
      requestHost: 'social.leprechaunswap.io',
      routingHost: 'social.leprechaunswap.io',
      previewName: null
    }),
    '/pay/pay_abc123'
  )
  assert.equal(
    siteHref('/pay/pay_abc123', {
      requestHost: 'social.leprechaunswap.io',
      routingHost: 'social.leprechaunswap.io',
      previewName: null
    }),
    '/pay/pay_abc123'
  )

  const checkout = await proxy(request('https://social.leprechaunswap.io/pay/pay_abc123', { host: 'social.leprechaunswap.io' }))
  assert.equal(checkout.status === 308, false)
  assert.equal(checkout.headers.get('location'), null)
  assert.match(checkout.headers.get('content-security-policy') ?? '', /nonce-/)
  assert.equal(checkout.headers.get('x-robots-tag'), 'noindex, nofollow')

  const legacy = await proxy(request('https://social.leprechaunswap.io/social/pay/pay_abc123', { host: 'social.leprechaunswap.io' }))
  assert.equal(legacy.status, 308)
  assert.equal(legacy.headers.get('location'), 'https://social.leprechaunswap.io/pay/pay_abc123')

  const payHome = await proxy(request('https://social.leprechaunswap.io/pay', { host: 'social.leprechaunswap.io' }))
  assert.equal(payHome.status, 308)
  assert.equal(payHome.headers.get('location'), 'https://pay.leprechaunswap.io/')

  const wwwPay = await proxy(request('https://www.leprechaunswap.io/pay'))
  assert.equal(wwwPay.status, 308)
  assert.equal(wwwPay.headers.get('location'), 'https://pay.leprechaunswap.io/')

  const wwwCheckout = await proxy(request('https://www.leprechaunswap.io/social/pay/pay_abc123'))
  assert.equal(wwwCheckout.status, 308)
  assert.equal(wwwCheckout.headers.get('location'), 'https://social.leprechaunswap.io/pay/pay_abc123')

  const payHost = await proxy(request('https://pay.leprechaunswap.io/', { host: 'pay.leprechaunswap.io' }))
  assert.equal(payHost.headers.get('location'), null)

  const onion = 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion'
  const onionCheckout = await proxy(request(`http://${onion}/social/pay/pay_abc123`, { host: onion }))
  assert.equal(onionCheckout.headers.get('location'), null)
  assert.equal(
    siteHref('/social/pay/pay_abc123', { requestHost: onion, routingHost: onion, previewName: null }),
    '/social/pay/pay_abc123'
  )

  const preview = await proxy(
    request('https://leprechaun-swap-git-main.vercel.app/pay/pay_abc123?__subdomain=social', {
      host: 'leprechaun-swap-git-main.vercel.app'
    })
  )
  assert.equal(preview.headers.get('location'), null)
})

test('apex section paths go to the subdomain and other apex paths still go to www', () => {
  assert.equal(
    redirectTargetFor({
      requestHost: 'leprechaunswap.io',
      routingHost: 'leprechaunswap.io',
      previewName: null,
      pathname: '/bazaar',
      search: '?x=1'
    }),
    'https://market.leprechaunswap.io/?x=1'
  )
  assert.equal(
    redirectTargetFor({
      requestHost: 'leprechaunswap.io',
      routingHost: 'leprechaunswap.io',
      previewName: null,
      pathname: '/faq',
      search: ''
    }),
    'https://www.leprechaunswap.io/faq'
  )
})
