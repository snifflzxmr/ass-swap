import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { SUBDOMAIN_ROUTES } from '../src/config.ts'
import { proxy } from '../src/proxy.ts'
import {
  canonicalUrl,
  canonicalUrlForHost,
  developerAliasTarget,
  previewOverrideAllowed,
  publicPathFor,
  redirectTargetFor,
  retiredBazaarTarget,
  retiredSocialTarget,
  rewritePathFor,
  siteHref
} from '../src/lib/site-hosts.ts'
import { visitorHostname } from '../src/lib/onion.ts'

function request(url: string, headers: Record<string, string> = {}) {
  const parsed = new URL(url)
  return new NextRequest(url, { headers: { host: parsed.host, ...headers } })
}

test('canonical section URLs use the matching subdomain root and nested path', () => {
  assert.equal(canonicalUrl('/pay'), 'https://pay.ass-swap.io/')
  assert.equal(canonicalUrl('/signals/btc'), 'https://signals.ass-swap.io/btc')
  assert.equal(canonicalUrl('/developers.md'), 'https://developers.ass-swap.io/index.md')
  assert.equal(canonicalUrl('/developers/llms.txt'), 'https://www.ass-swap.io/developers/llms.txt')
  assert.equal(canonicalUrl('/faq'), 'https://www.ass-swap.io/faq')
  assert.equal(canonicalUrl('/nojs'), 'https://www.ass-swap.io/nojs')
  assert.equal(canonicalUrl('/widget'), 'https://www.ass-swap.io/widget')
})

test('www section paths permanently redirect and keep the query string', async () => {
  const pay = await proxy(request('https://www.ass-swap.io/pay?utm=1'))
  assert.equal(pay.status, 308)
  assert.equal(pay.headers.get('location'), 'https://pay.ass-swap.io/?utm=1')

  const faq = await proxy(request('https://www.ass-swap.io/faq'))
  assert.equal(faq.headers.get('location'), null)
})

test('a section host rewrites nested paths onto the internal route', async () => {
  assert.equal(rewritePathFor('pay.ass-swap.io', '/'), '/pay')
  assert.equal(rewritePathFor('signals.ass-swap.io', '/btc/feed.xml'), '/signals/btc/feed.xml')
  assert.equal(rewritePathFor('pay.ass-swap.io', '/llms.txt'), null)

  const home = await proxy(request('https://pay.ass-swap.io/', { host: 'pay.ass-swap.io' }))
  assert.equal(home.headers.get('location'), null)
  assert.match(home.headers.get('content-security-policy') ?? '', /nonce-/)
  assert.match(home.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/)

  const legacy = await proxy(request('https://pay.ass-swap.io/pay', { host: 'pay.ass-swap.io' }))
  assert.equal(legacy.status, 308)
  assert.equal(legacy.headers.get('location'), 'https://pay.ass-swap.io/')
})

test('preview, localhost, and onion keep path-based routes unless the preview override is set', async () => {
  const preview = await proxy(request('https://leprechaun-swap-git-main.vercel.app/pay'))
  assert.equal(preview.headers.get('location'), null)

  const local = await proxy(request('http://localhost:3000/pay'))
  assert.equal(local.headers.get('location'), null)

  assert.equal(previewOverrideAllowed('www.ass-swap.io', 'preview'), false)
  assert.equal(previewOverrideAllowed('leprechaun-swap-git-main.vercel.app', 'production'), false)
  assert.equal(previewOverrideAllowed('leprechaun-swap-git-main.vercel.app', 'preview'), true)

  const overridden = await proxy(
    request('https://leprechaun-swap-git-main.vercel.app/?__subdomain=pay', {
      host: 'leprechaun-swap-git-main.vercel.app'
    })
  )
  assert.equal(overridden.headers.get('location'), null)

  const previewRedirect = await proxy(
    request('https://leprechaun-swap-git-main.vercel.app/pay?x=1&__subdomain=pay', {
      host: 'leprechaun-swap-git-main.vercel.app'
    })
  )
  assert.equal(previewRedirect.status, 308)
  assert.match(previewRedirect.headers.get('location') ?? '', /\/\?/)
  assert.match(previewRedirect.headers.get('location') ?? '', /__subdomain=pay/)
})

test('site hrefs stay on the current host in preview and jump hosts in production', () => {
  const pay = SUBDOMAIN_ROUTES.find(route => route.name === 'pay')
  assert.ok(pay)
  assert.equal(publicPathFor('/pay', pay), '/')
  assert.equal(
    siteHref('/pay', { requestHost: 'www.ass-swap.io', routingHost: 'www.ass-swap.io', previewName: null }),
    'https://pay.ass-swap.io/'
  )
  assert.equal(siteHref('/pay', { requestHost: 'localhost', routingHost: 'localhost', previewName: null }), '/pay')
  assert.equal(
    siteHref('/faq', { requestHost: 'pay.ass-swap.io', routingHost: 'pay.ass-swap.io', previewName: null }),
    'https://www.ass-swap.io/faq'
  )
  const production = { requestHost: 'www.ass-swap.io', routingHost: 'www.ass-swap.io', previewName: null }
  const paper = siteHref('/paper-wallet', production)
  const node = siteHref('/node', production)
  assert.equal(paper, 'https://paper.ass-swap.io/')
  assert.equal(node, 'https://node.ass-swap.io/')
  assert.equal(siteHref(paper, production), paper)
  assert.equal(siteHref(node, production), node)
  assert.equal(siteHref(paper, production).startsWith('/https://'), false)
})

test('developer aliases do not loop with the developers host or preview override', async () => {
  assert.equal(
    developerAliasTarget({
      requestHost: 'localhost',
      routingHost: 'developers.ass-swap.io',
      previewName: 'developers',
      pathname: '/quickstart',
      search: '?__subdomain=developers'
    }),
    null
  )
  assert.equal(rewritePathFor('developers.ass-swap.io', '/quickstart'), '/developers/quickstart')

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

  const production = await proxy(request('https://developers.ass-swap.io/docs', { host: 'developers.ass-swap.io' }))
  assert.equal(production.status, 308)
  assert.equal(production.headers.get('location'), 'https://developers.ass-swap.io/')
})

test('status and pay hrefs keep preview query parameters', () => {
  const preview = { requestHost: 'localhost', routingHost: 'status.ass-swap.io', previewName: 'status' }
  assert.equal(siteHref('/status/ABC?network=maya', preview), '/ABC?network=maya&__subdomain=status')
  assert.equal(
    siteHref('/pay', { requestHost: 'pay.ass-swap.io', routingHost: 'pay.ass-swap.io', previewName: null }),
    '/'
  )
  assert.equal(siteHref('/pay', { requestHost: 'localhost', routingHost: 'localhost', previewName: null }), '/pay')
  assert.equal(
    siteHref('/pay', { requestHost: 'localhost', routingHost: 'pay.ass-swap.io', previewName: 'pay' }),
    '/?__subdomain=pay'
  )
})

test('retired Social URLs redirect to the swap homepage', async () => {
  const onion = 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion'
  assert.equal(
    retiredSocialTarget({
      requestHost: 'www.ass-swap.io',
      routingHost: 'www.ass-swap.io',
      previewName: null,
      pathname: '/social/u/snifflz'
    }),
    'https://www.ass-swap.io/'
  )
  assert.equal(
    retiredSocialTarget({
      requestHost: 'social.ass-swap.io',
      routingHost: 'social.ass-swap.io',
      previewName: null,
      pathname: '/'
    }),
    'https://www.ass-swap.io/'
  )
  assert.equal(
    retiredSocialTarget({
      requestHost: onion,
      routingHost: onion,
      previewName: null,
      pathname: '/social'
    }),
    `http://${onion}/`
  )
  assert.equal(
    retiredSocialTarget({
      requestHost: 'localhost',
      routingHost: 'localhost',
      previewName: null,
      pathname: '/social/login'
    }),
    '/'
  )

  const www = await proxy(request('https://www.ass-swap.io/social/u/snifflz'))
  assert.equal(www.status, 308)
  assert.equal(www.headers.get('location'), 'https://www.ass-swap.io/')

  const host = await proxy(request('https://social.ass-swap.io/u/snifflz', { host: 'social.ass-swap.io' }))
  assert.equal(host.status, 308)
  assert.equal(host.headers.get('location'), 'https://www.ass-swap.io/')

  const onionReq = await proxy(request(`http://${onion}/social/login`, { host: onion }))
  assert.equal(onionReq.status, 308)
  assert.equal(onionReq.headers.get('location'), `http://${onion}/`)

  const local = await proxy(request('http://localhost:3000/social'))
  assert.equal(local.status, 308)
  assert.equal(local.headers.get('location'), 'http://localhost:3000/')
})

test('retired Bazaar URLs redirect to the swap homepage', async () => {
  const onion = 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion'
  assert.equal(
    retiredBazaarTarget({
      requestHost: 'www.ass-swap.io',
      routingHost: 'www.ass-swap.io',
      previewName: null,
      pathname: '/bazaar/listing/lst_abc'
    }),
    'https://www.ass-swap.io/'
  )
  assert.equal(
    retiredBazaarTarget({
      requestHost: 'market.ass-swap.io',
      routingHost: 'market.ass-swap.io',
      previewName: null,
      pathname: '/'
    }),
    'https://www.ass-swap.io/'
  )
  assert.equal(
    retiredBazaarTarget({
      requestHost: onion,
      routingHost: onion,
      previewName: null,
      pathname: '/bazaar'
    }),
    `http://${onion}/`
  )
  assert.equal(
    retiredBazaarTarget({
      requestHost: 'localhost',
      routingHost: 'localhost',
      previewName: null,
      pathname: '/bazaar/login'
    }),
    '/'
  )

  const www = await proxy(request('https://www.ass-swap.io/bazaar/listing/lst_abc'))
  assert.equal(www.status, 308)
  assert.equal(www.headers.get('location'), 'https://www.ass-swap.io/')

  const host = await proxy(request('https://market.ass-swap.io/sell', { host: 'market.ass-swap.io' }))
  assert.equal(host.status, 308)
  assert.equal(host.headers.get('location'), 'https://www.ass-swap.io/')

  const onionReq = await proxy(request(`http://${onion}/bazaar/login`, { host: onion }))
  assert.equal(onionReq.status, 308)
  assert.equal(onionReq.headers.get('location'), `http://${onion}/`)

  const local = await proxy(request('http://localhost:3000/bazaar'))
  assert.equal(local.status, 308)
  assert.equal(local.headers.get('location'), 'http://localhost:3000/')
})

test('X-Leprechaun-Onion keeps section paths on the mirror when Vercel overwrites forwarded host', async () => {
  const onion = 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion'
  const sections = ['/pay', '/node']
  for (const path of sections) {
    const marked = await proxy(
      request(`https://www.ass-swap.io${path}`, {
        host: 'www.ass-swap.io',
        'x-forwarded-host': 'www.ass-swap.io',
        'x-leprechaun-onion': '1'
      })
    )
    assert.equal(marked.status === 308, false, path)
    assert.equal(marked.headers.get('location'), null, path)
  }

  const spoofClearnet = await proxy(request('https://www.ass-swap.io/social'))
  assert.equal(spoofClearnet.status, 308)
  assert.equal(spoofClearnet.headers.get('location'), 'https://www.ass-swap.io/')

  const onionSocial = await proxy(
    request('https://www.ass-swap.io/social', {
      host: 'www.ass-swap.io',
      'x-forwarded-host': 'www.ass-swap.io',
      'x-leprechaun-onion': '1'
    })
  )
  assert.equal(onionSocial.status, 308)
  assert.equal(onionSocial.headers.get('location'), `http://${onion}/`)

  const onionBazaar = await proxy(
    request('https://www.ass-swap.io/bazaar', {
      host: 'www.ass-swap.io',
      'x-forwarded-host': 'www.ass-swap.io',
      'x-leprechaun-onion': '1'
    })
  )
  assert.equal(onionBazaar.status, 308)
  assert.equal(onionBazaar.headers.get('location'), `http://${onion}/`)

  assert.equal(canonicalUrlForHost('/pay', onion), `http://${onion}/pay`)
  assert.equal(
    visitorHostname('www.ass-swap.io', 'www.ass-swap.io', '1'),
    onion
  )
})

test('an onion visitor stays on path routes even when the mirror forwards a clearnet Host', async () => {
  const onion = 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion'
  const sections = ['/pay', '/paper-wallet', '/signals', '/node', '/status', '/developers', '/guides', '/pools', '/time-machine', '/track', '/rescue', '/verify']
  for (const path of sections) {
    const direct = await proxy(request(`http://${onion}${path}`, { host: onion }))
    assert.equal(direct.headers.get('location'), null, path)
    const forwarded = await proxy(
      request(`https://www.ass-swap.io${path}`, {
        host: 'www.ass-swap.io',
        'x-forwarded-host': onion
      })
    )
    assert.equal(forwarded.status === 308, false, path)
    assert.equal(forwarded.headers.get('location'), null, path)
  }

  const www = await proxy(request('https://www.ass-swap.io/social'))
  assert.equal(www.status, 308)
  assert.equal(www.headers.get('location'), 'https://www.ass-swap.io/')

  assert.equal(
    siteHref('/pay', { requestHost: onion, routingHost: onion, previewName: null }),
    '/pay'
  )
})

test('apex section paths go to the subdomain and other apex paths still go to www', () => {
  assert.equal(
    redirectTargetFor({
      requestHost: 'ass-swap.io',
      routingHost: 'ass-swap.io',
      previewName: null,
      pathname: '/pay',
      search: '?x=1'
    }),
    'https://pay.ass-swap.io/?x=1'
  )
  assert.equal(
    redirectTargetFor({
      requestHost: 'ass-swap.io',
      routingHost: 'ass-swap.io',
      previewName: null,
      pathname: '/faq',
      search: ''
    }),
    'https://www.ass-swap.io/faq'
  )
})
