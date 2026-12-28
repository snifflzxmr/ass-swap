import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { proxy } from '../src/proxy.ts'
import { rewritePathFor } from '../src/lib/site-hosts.ts'

const SOURCE_ROOT = new URL('../src', import.meta.url)

function walk(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) out.push(...walk(path))
    else if (/\.(tsx|ts)$/.test(name)) out.push(path)
  }
  return out
}

function request(url: string, host: string) {
  return new NextRequest(url, { headers: { host } })
}

async function follow(start: string, host: string, limit = 6): Promise<{ status: number; location: string | null; hops: string[] }> {
  const hops: string[] = []
  let current = start
  for (let i = 0; i < limit; i++) {
    hops.push(current)
    const response = await proxy(request(current, host))
    const location = response.headers.get('location')
    if (!location || response.status < 300 || response.status >= 400) {
      return { status: response.status, location, hops }
    }
    const next = new URL(location, current).toString()
    if (hops.includes(next)) {
      throw new Error(`redirect loop: ${[...hops, next].join(' -> ')}`)
    }
    current = next
  }
  throw new Error(`too many redirects: ${hops.join(' -> ')}`)
}

test('preview subdomain aliases and nested paths do not redirect-loop', async () => {
  const host = 'leprechaun-swap-git-main.vercel.app'
  const origin = `https://${host}`
  const paths = [
    '/quickstart?__subdomain=developers',
    '/docs?__subdomain=developers',
    '/api-docs?__subdomain=developers',
    '/sdk?__subdomain=developers',
    '/sdks?__subdomain=developers',
    '/?__subdomain=developers',
    '/quickstart?__subdomain=developers',
    '/?__subdomain=signals',
    '/btc?__subdomain=signals',
    '/all.md?__subdomain=signals',
    '/feed.xml?__subdomain=signals',
    '/btc/feed.xml?__subdomain=signals',
    '/?__subdomain=guides',
    '/private-xmr?__subdomain=guides',
    '/?__subdomain=pools',
    '/index.md?__subdomain=pools',
    '/?__subdomain=pay',
    '/?__subdomain=status',
    '/ABC?__subdomain=status&network=maya',
    '/?__subdomain=developers',
    '/index.md?__subdomain=developers',
    '/quickstart.md?__subdomain=developers'
  ]
  for (const path of paths) {
    const result = await follow(`${origin}${path}`, host)
    assert.equal(result.location, null, `${path} ended at ${result.hops.join(' -> ')}`)
  }
})

test('section markdown and feed paths rewrite onto the internal routes', () => {
  assert.equal(rewritePathFor('signals.leprechaunswap.io', '/index.md'), '/signals.md')
  assert.equal(rewritePathFor('signals.leprechaunswap.io', '/btc.md'), '/signals/btc.md')
  assert.equal(rewritePathFor('signals.leprechaunswap.io', '/feed.xml'), '/signals/feed.xml')
  assert.equal(rewritePathFor('signals.leprechaunswap.io', '/xmr/feed.atom'), '/signals/xmr/feed.atom')
  assert.equal(rewritePathFor('developers.leprechaunswap.io', '/index.md'), '/developers.md')
  assert.equal(rewritePathFor('developers.leprechaunswap.io', '/quickstart.md'), '/developers/quickstart.md')
  assert.equal(rewritePathFor('pools.leprechaunswap.io', '/index.md'), '/pools.md')
  assert.equal(rewritePathFor('guides.leprechaunswap.io', '/private-xmr.md'), '/guides/private-xmr.md')
  assert.equal(rewritePathFor('pay.leprechaunswap.io', '/index.md'), '/pay.md')
})

test('section page sources do not hardcode old moved-section hrefs', () => {
  const files = walk(SOURCE_ROOT.pathname).filter(path => !path.includes('/lib/nojs/') && !path.includes('/lib/agent/'))
  const leftover: string[] = []
  const pattern = /(?:href|action)=["'`](\/(?:bazaar|pay|paper-wallet|signals|node|status|developers|guides|pools|time-machine|track|rescue|verify)(?:\/[^"'`]*)?)["'`]/g
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(pattern)) {
      const start = match.index ?? 0
      const tagStart = source.lastIndexOf('<', start)
      const tag = source.slice(tagStart, start)
      if (tag.includes('SiteAnchor') || tag.includes('SiteLink')) continue
      leftover.push(`${file.replace(SOURCE_ROOT.pathname, 'src')}: ${match[1]}`)
    }
  }
  assert.deepEqual(leftover, [])
})

test('rendered subdomain pages keep public links and resolve markdown and feeds', async t => {
  const origin = process.env.SUBDOMAIN_CRAWL_ORIGIN || 'http://localhost:3000'
  let probe: Response
  try {
    probe = await fetch(`${origin}/?__subdomain=signals`, { redirect: 'manual' })
  } catch {
    t.skip('local server is not running')
    return
  }
  if (!probe.ok && probe.status !== 308) {
    t.skip(`local server returned ${probe.status}`)
    return
  }

  const pages = [
    { name: 'signals', path: '/?__subdomain=signals' },
    { name: 'guides', path: '/?__subdomain=guides' },
    { name: 'developers', path: '/?__subdomain=developers' },
    { name: 'pools', path: '/?__subdomain=pools' },
    { name: 'status', path: '/?__subdomain=status' },
    { name: 'track', path: '/?__subdomain=track' },
    { name: 'pay', path: '/?__subdomain=pay' }
  ]
  const oldPath = /(?:href|action)=["'](\/(?:bazaar|pay|paper-wallet|signals|node|status|developers|guides|pools|time-machine|track|rescue|verify)(?:\/[^"']*)?)["']/

  for (const page of pages) {
    const response = await fetch(`${origin}${page.path}`, { redirect: 'manual' })
    assert.equal(response.status, 200, `${page.path} should render`)
    const html = await response.text()
    const match = html.match(oldPath)
    assert.equal(match, null, `${page.name} still links to ${match?.[1]}`)
  }

  const markdown = await fetch(`${origin}/index.md?__subdomain=signals`)
  assert.equal(markdown.status, 200)
  assert.match(markdown.headers.get('content-type') || '', /markdown/)

  const feed = await fetch(`${origin}/btc/feed.xml?__subdomain=signals`)
  assert.equal(feed.status, 200)
  assert.match(await feed.text(), /<rss/)

  const developersMd = await fetch(`${origin}/quickstart.md?__subdomain=developers`)
  assert.equal(developersMd.status, 200)
  assert.match(developersMd.headers.get('content-type') || '', /markdown/)

  const quickstart = await fetch(`${origin}/quickstart?__subdomain=developers`, { redirect: 'manual' })
  assert.equal(quickstart.status, 200)
})
