import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { currentSiteSection, PRIMARY_NAV_IDS, REQUIRED_MOBILE_MENU_IDS, SITE_NAV_SECTIONS } from '../src/lib/site-nav.ts'
import { siteHref } from '../src/lib/site-hosts.ts'

const REQUIRED = [
  'swap',
  'market',
  'social',
  'pay',
  'track',
  'node',
  'status',
  'guides',
  'pools',
  'paper',
  'signals',
  'time-machine',
  'rescue',
  'verify',
  'developers'
]

test('the mobile menu config lists every site section', () => {
  assert.deepEqual([...REQUIRED_MOBILE_MENU_IDS], REQUIRED)
  assert.deepEqual(
    SITE_NAV_SECTIONS.map(section => section.path),
    ['/', '/bazaar', '/social', '/pay', '/track', '/node', '/status', '/guides', '/pools', '/paper-wallet', '/signals', '/time-machine', '/rescue', '/verify', '/developers']
  )
  assert.deepEqual([...PRIMARY_NAV_IDS], ['swap', 'market', 'social', 'track'])
})

test('section hrefs stay absolute on clearnet and path-based on onion and localhost', () => {
  const onion = 'leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion'
  for (const section of SITE_NAV_SECTIONS) {
    const clearnet = siteHref(section.path, { requestHost: 'www.leprechaunswap.io', routingHost: 'www.leprechaunswap.io', previewName: null })
    if (section.path === '/') assert.equal(clearnet, '/')
    else assert.match(clearnet, /^https:\/\/[a-z0-9-]+\.leprechaunswap\.io\//)

    assert.equal(siteHref(section.path, { requestHost: onion, routingHost: onion, previewName: null }), section.path)
    assert.equal(siteHref(section.path, { requestHost: 'localhost', routingHost: 'localhost', previewName: null }), section.path)
  }

  assert.equal(
    siteHref('/social', { requestHost: 'market.leprechaunswap.io', routingHost: 'market.leprechaunswap.io', previewName: null }),
    'https://social.leprechaunswap.io/'
  )
})

test('the current section follows the host, preview, and path', () => {
  assert.equal(currentSiteSection({ pathname: '/', routingHost: 'www.leprechaunswap.io', previewName: null }), 'swap')
  assert.equal(currentSiteSection({ pathname: '/bazaar', routingHost: 'www.leprechaunswap.io', previewName: null }), 'market')
  assert.equal(currentSiteSection({ pathname: '/', routingHost: 'market.leprechaunswap.io', previewName: null }), 'market')
  assert.equal(currentSiteSection({ pathname: '/login', routingHost: 'social.leprechaunswap.io', previewName: null }), 'social')
  assert.equal(currentSiteSection({ pathname: '/', routingHost: 'localhost', previewName: 'guides' }), 'guides')
  assert.equal(currentSiteSection({ pathname: '/status', routingHost: 'status.leprechaunswap.io', previewName: null }), 'status')
})

test('the header and drawer render every required section from the shared config', () => {
  const header = readFileSync(new URL('../src/components/header/header.tsx', import.meta.url), 'utf8')
  const menu = readFileSync(new URL('../src/components/global-menu/global-menu.tsx', import.meta.url), 'utf8')
  const button = readFileSync(new URL('../src/components/global-menu/global-menu-button.tsx', import.meta.url), 'utf8')
  const plain = readFileSync(new URL('../src/components/plain-site-header.tsx', import.meta.url), 'utf8')

  assert.match(header, /site-masthead-scroll/)
  assert.match(header, /OnionSiteButton/)
  assert.match(header, /site-nav-theme/)
  assert.match(header, /<ThemeSwitchButton \/>/)
  const css = readFileSync(new URL('../src/app/swap-instrument.css', import.meta.url), 'utf8')
  assert.match(css, /\.site-nav-theme/)
  assert.match(css, /\.site-nav-onion,\n\.site-nav-theme \{\n  display: inline-flex;/)
  assert.match(header, /href=\{socialHref\}/)
  for (const path of ['/', '/bazaar', '/social', '/pay', '/track', '/node', '/status', '/guides', '/pools', '/paper-wallet', '/signals', '/time-machine', '/rescue', '/verify', '/developers']) {
    assert.match(menu, new RegExp(`hrefFor\\('${path}'\\)`), path)
  }
  assert.match(menu, /header\('history'\)/)
  assert.match(menu, /header\('wallet'\)/)
  assert.match(menu, /OnionSiteButton/)
  assert.match(menu, /ThemeSwitchButton/)
  assert.match(menu, /LanguageSwitchButton/)
  assert.match(menu, /id="site-nav-drawer"/)
  assert.match(menu, /lockPageScroll/)
  assert.match(menu, /unlockPageScroll/)
  assert.match(menu, /overscroll-contain/)
  const lock = readFileSync(new URL('../src/lib/scroll-lock.ts', import.meta.url), 'utf8')
  assert.match(lock, /overflow = 'hidden'/)
  assert.match(lock, /position = 'fixed'/)
  assert.match(lock, /scrollTo\(0, scrollY\)/)
  const developers = readFileSync(new URL('../src/app/developers/page.tsx', import.meta.url), 'utf8')
  assert.match(developers, /developers-doc/)
  assert.match(button, /aria-expanded=\{open\}/)
  assert.match(button, /aria-controls="site-nav-drawer"/)
  assert.match(plain, /<Header \/>/)

  for (const id of REQUIRED) {
    assert.equal(SITE_NAV_SECTIONS.some(section => section.id === id), true, id)
  }
})
