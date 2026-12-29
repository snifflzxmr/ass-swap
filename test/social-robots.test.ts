import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { proxy } from '../src/proxy.ts'
import { socialRobotsTag } from '../src/lib/social/robots.ts'

function request(url: string, headers: Record<string, string> = {}) {
  const parsed = new URL(url)
  return new NextRequest(url, { headers: { host: parsed.host, ...headers } })
}

test('the Social landing stays indexable and the other Social pages are noindex', async () => {
  assert.equal(socialRobotsTag('/social', 'localhost'), null)
  assert.equal(socialRobotsTag('/', 'social.leprechaunswap.io'), null)
  for (const path of ['/social/register', '/social/login', '/social/rules', '/social/share', '/social/register/challenge', '/social/login/challenge', '/social/following']) {
    assert.equal(socialRobotsTag(path, 'localhost'), 'noindex, nofollow', path)
  }
  assert.equal(socialRobotsTag('/register', 'social.leprechaunswap.io'), 'noindex, nofollow')
  assert.equal(socialRobotsTag('/login/challenge', 'social.leprechaunswap.io'), 'noindex, nofollow')

  const landing = await proxy(request('https://social.leprechaunswap.io/', { host: 'social.leprechaunswap.io' }))
  assert.equal(landing.headers.get('x-robots-tag'), null)

  const login = await proxy(request('https://social.leprechaunswap.io/login', { host: 'social.leprechaunswap.io' }))
  assert.equal(login.headers.get('x-robots-tag'), 'noindex, nofollow')

  const rules = await proxy(request('http://localhost:3000/social/rules'))
  assert.equal(rules.headers.get('x-robots-tag'), 'noindex, nofollow')

  const home = await proxy(request('http://localhost:3000/social'))
  assert.equal(home.headers.get('x-robots-tag'), null)

  for (const file of [
    'src/app/social/register/page.tsx',
    'src/app/social/login/page.tsx',
    'src/app/social/register/challenge/page.tsx',
    'src/app/social/login/challenge/page.tsx',
    'src/app/social/share/page.tsx',
    'src/app/social/rules/page.tsx'
  ]) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    assert.match(source, /noindex|socialGenericMetadata\([^)]+,\s*true\)/, file)
  }
})
