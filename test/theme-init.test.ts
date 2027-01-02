import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { themeInitScript } from '../src/lib/theme-init.ts'
import { widgetThemeScript } from '../src/app/widget/theme.ts'
import { DEFAULT_THEME, THEME_NAMES, parseThemePreference, readThemeCookie, themeCookieDomain, themeCookieHeader } from '../src/lib/theme-preference.ts'
import { resolveLookup } from '../src/lib/swap-status-model.ts'

const layout = readFileSync(new URL('../src/app/layout.tsx', import.meta.url), 'utf8')
const csp = readFileSync(new URL('../src/lib/security-headers.ts', import.meta.url), 'utf8')
const widget = readFileSync(new URL('../src/app/widget/theme.ts', import.meta.url), 'utf8')
const widgetUi = readFileSync(new URL('../src/app/widget/widget.tsx', import.meta.url), 'utf8')
const sync = readFileSync(new URL('../src/components/theme-cookie-sync.tsx', import.meta.url), 'utf8')

test('theme script defaults to Monero and keeps a saved choice', () => {
  assert.match(themeInitScript, /localStorage\.getItem\('theme'\)/)
  assert.match(themeInitScript, /document\.cookie/)
  assert.match(themeInitScript, /Domain=\.ass-swap\.io/)
  assert.match(themeInitScript, /SameSite=Lax/)
  assert.match(themeInitScript, /classList\.remove\('light','dark','plasma','tor','monero','cannabis','psilocybin'\)/)
  assert.match(themeInitScript, /'plasma'/)
  assert.match(themeInitScript, /'tor'/)
  assert.match(themeInitScript, /'monero'/)
  assert.match(themeInitScript, /'cannabis'/)
  assert.match(themeInitScript, /'psilocybin'/)
  assert.match(themeInitScript, /colorScheme/)
  assert.equal(themeInitScript.includes('nonce'), false)
  assert.equal(themeInitScript.includes('prefers-color-scheme'), false)
})

test('the root layout boots that script and remembers a choice via next-themes', () => {
  assert.match(layout, /id="theme-init"/)
  assert.match(layout, /defaultTheme="monero"/)
  assert.match(layout, /enableSystem=\{false\}/)
  assert.match(layout, /storageKey=\{widgetPage \? WIDGET_THEME_STORAGE_KEY : 'theme'\}/)
  assert.match(layout, /WIDGET_THEME_STORAGE_KEY/)
  assert.match(layout, /'cannabis'/)
  assert.match(layout, /'psilocybin'/)
  assert.match(layout, /ThemeCookieSync/)
  assert.match(layout, /parseThemePreference/)
  assert.equal(layout.includes('disableTransitionOnChange'), false)
})

test('the theme work does not loosen the content security policy', () => {
  assert.match(csp, /script-src/)
  assert.match(csp, /'nonce-\$\{nonce\}'/)
  assert.match(csp, /strict-dynamic/)
  assert.equal(csp.includes('script-src *'), false)
  assert.match(csp, /unsafe-inline/)
  assert.equal(csp.includes('attribution-reporting'), false)
  assert.equal(csp.includes('Cross-Origin-Embedder-Policy'), false)
})

test('the widget embed does not write the shared theme key or cookie', () => {
  assert.equal(widget.includes('document.cookie'), false)
  assert.equal(widget.includes("localStorage.setItem('theme'"), false)
  assert.equal(widget.includes('localStorage.setItem("theme"'), false)
  assert.match(widget, /widget-theme/)
  assert.match(widgetUi, /setTheme\('monero'\)/)
  assert.match(themeInitScript, /\/widget/)
  assert.match(sync, /addEventListener\('storage'/)
  assert.match(sync, /stopImmediatePropagation/)
  assert.match(sync, /readThemeCookie/)
})

test('theme cookie helpers keep only a theme name and the site domain', () => {
  assert.equal(parseThemePreference('cannabis'), 'cannabis')
  assert.equal(parseThemePreference('light'), 'monero')
  assert.equal(DEFAULT_THEME, 'monero')
  assert.equal(parseThemePreference('nope'), null)
  assert.equal(themeCookieDomain('www.ass-swap.io'), '.ass-swap.io')
  assert.equal(themeCookieDomain('pay.ass-swap.io'), '.ass-swap.io')
  assert.equal(themeCookieDomain('ass-swap.io'), '.ass-swap.io')
  assert.equal(themeCookieDomain('localhost'), undefined)
  assert.equal(themeCookieDomain('example.onion'), undefined)
  assert.equal(readThemeCookie('theme=plasma; other=1'), 'plasma')
  const header = themeCookieHeader('tor', 'track.ass-swap.io', 'https:')
  assert.match(header, /^theme=tor;/)
  assert.match(header, /Domain=\.ass-swap\.io/)
  assert.match(header, /SameSite=Lax/)
  assert.match(header, /Secure/)
  assert.equal(themeCookieHeader('monero', 'localhost', 'http:').includes('Domain='), false)
  assert.equal(themeCookieHeader('monero', 'localhost', 'http:').includes('Secure'), false)
})

function applyTheme(options: {
  hostname: string
  userAgent: string
  rtc?: boolean
  saved?: string | null
  cookie?: string | null
  dark?: boolean
  pathname?: string
  protocol?: string
}) {
  const store: Record<string, string> = {}
  if (options.saved) store.theme = options.saved
  let cookie = options.cookie ? `theme=${options.cookie}` : ''
  const writes: string[] = []
  const classes = new Set<string>()
  const context = vm.createContext({
    location: {
      hostname: options.hostname,
      pathname: options.pathname ?? '/',
      protocol: options.protocol ?? 'https:'
    },
    navigator: { userAgent: options.userAgent },
    localStorage: {
      getItem: (key: string) => (key in store ? store[key] : null),
      setItem: (key: string, value: string) => {
        store[key] = value
      }
    },
    matchMedia: () => ({ matches: !!options.dark }),
    document: {
      get cookie() {
        return cookie
      },
      set cookie(value: string) {
        writes.push(value)
        const pair = value.split(';')[0] ?? ''
        cookie = pair
      },
      documentElement: {
        classList: {
          remove: (...names: string[]) => names.forEach(name => classes.delete(name)),
          add: (name: string) => classes.add(name)
        },
        style: {} as { colorScheme?: string }
      }
    },
    window: {
      RTCPeerConnection: options.rtc ? function RTCPeerConnection() {} : undefined,
      webkitRTCPeerConnection: undefined,
      mozRTCPeerConnection: undefined
    }
  })
  vm.runInContext(themeInitScript, context)
  return {
    classes: [...classes],
    saved: store.theme ?? null,
    cookie,
    writes,
    colorScheme: context.document.documentElement.style.colorScheme
  }
}

const firefox = 'Mozilla/5.0 (Windows NT 10.0; rv:128.0) Gecko/20100101 Firefox/128.0'
const chrome = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'

test('an onion host with no saved theme starts on Monero and stores that choice', () => {
  const result = applyTheme({ hostname: 'example.onion', userAgent: chrome, rtc: true, protocol: 'http:' })
  assert.deepEqual(result.classes, ['monero'])
  assert.equal(result.saved, 'monero')
  assert.equal(result.colorScheme, 'dark')
  assert.equal(result.writes.some(value => value.includes('Domain=')), false)
  assert.equal(result.writes.some(value => value.includes('Secure')), false)
  assert.match(result.cookie, /^theme=monero$/)
})

test('a saved forest theme migrates to Monero on Tor Browser', () => {
  const result = applyTheme({ hostname: 'www.ass-swap.io', userAgent: firefox, rtc: false, saved: 'dark' })
  assert.deepEqual(result.classes, ['monero'])
  assert.equal(result.saved, 'monero')
})

test('clearnet with no choice uses the Monero theme even when the OS is light', () => {
  const result = applyTheme({ hostname: 'www.ass-swap.io', userAgent: chrome, rtc: true, dark: false })
  assert.deepEqual(result.classes, ['monero'])
  assert.equal(result.saved, 'monero')
  assert.equal(result.colorScheme, 'dark')
})

test('a saved cannabis theme is kept', () => {
  const result = applyTheme({ hostname: 'www.ass-swap.io', userAgent: chrome, rtc: true, saved: 'cannabis' })
  assert.deepEqual(result.classes, ['cannabis'])
  assert.equal(result.saved, 'cannabis')
  assert.equal(result.colorScheme, 'dark')
  assert.match(result.writes[0] ?? '', /Domain=\.ass-swap\.io/)
  assert.match(result.writes[0] ?? '', /Secure/)
})

test('a cookie theme wins over a different localStorage theme on a section host', () => {
  const result = applyTheme({
    hostname: 'pay.ass-swap.io',
    userAgent: chrome,
    rtc: true,
    saved: 'dark',
    cookie: 'plasma'
  })
  assert.deepEqual(result.classes, ['plasma'])
  assert.equal(result.saved, 'plasma')
  assert.match(result.cookie, /^theme=plasma$/)
})

test('a cookie set on www is enough for track with empty localStorage', () => {
  const result = applyTheme({
    hostname: 'track.ass-swap.io',
    userAgent: chrome,
    rtc: true,
    cookie: 'cannabis'
  })
  assert.deepEqual(result.classes, ['cannabis'])
  assert.equal(result.saved, 'cannabis')
})

test('the widget path paints Monero and leaves the parent theme key and cookie alone', () => {
  const result = applyTheme({
    hostname: 'www.ass-swap.io',
    userAgent: chrome,
    rtc: true,
    saved: 'cannabis',
    cookie: 'cannabis',
    pathname: '/widget'
  })
  assert.deepEqual(result.classes, ['monero'])
  assert.equal(result.saved, 'cannabis')
  assert.equal(result.writes.length, 0)
  assert.match(result.cookie, /^theme=cannabis$/)
})

test('the widget paint script does not change a saved site theme', () => {
  const store: Record<string, string> = { theme: 'plasma' }
  const classes = new Set<string>(['plasma'])
  const context = vm.createContext({
    localStorage: {
      getItem: (key: string) => (key in store ? store[key] : null),
      setItem: (key: string, value: string) => {
        store[key] = value
      }
    },
    document: {
      cookie: 'theme=plasma',
      documentElement: {
        classList: {
          remove: (...names: string[]) => names.forEach(name => classes.delete(name)),
          add: (name: string) => classes.add(name)
        },
        style: {} as { colorScheme?: string }
      }
    }
  })
  vm.runInContext(widgetThemeScript('light'), context)
  assert.equal(store.theme, 'plasma')
  assert.equal(context.document.cookie, 'theme=plasma')
  assert.deepEqual([...classes], ['monero'])
})

test('a saved psilocybin theme is kept', () => {
  const result = applyTheme({ hostname: 'www.ass-swap.io', userAgent: chrome, rtc: true, saved: 'psilocybin' })
  assert.deepEqual(result.classes, ['psilocybin'])
  assert.equal(result.saved, 'psilocybin')
  assert.equal(result.colorScheme, 'dark')
})

test('a saved light theme is rewritten to Monero', () => {
  const result = applyTheme({ hostname: 'www.ass-swap.io', userAgent: chrome, rtc: true, saved: 'light', dark: false })
  assert.deepEqual(result.classes, ['monero'])
  assert.equal(result.saved, 'monero')
  assert.equal(result.colorScheme, 'dark')
})

test('retired preferences in cookies and localStorage migrate to Monero', () => {
  assert.deepEqual([...THEME_NAMES], ['plasma', 'tor', 'monero', 'cannabis', 'psilocybin'])
  for (const legacy of ['dark', 'light', 'system']) {
    assert.equal(parseThemePreference(legacy), 'monero')
    assert.equal(readThemeCookie('theme=' + legacy), 'monero')
    for (const options of [
      { cookie: legacy, saved: 'plasma' },
      { saved: legacy },
      { cookie: legacy, hostname: 'example.onion' }
    ]) {
      const result = applyTheme({ hostname: 'www.ass-swap.io', userAgent: chrome, rtc: true, ...options })
      assert.deepEqual(result.classes, ['monero'])
      assert.equal(result.saved, 'monero')
      assert.equal(result.cookie, 'theme=monero')
    }
  }
  for (const kept of THEME_NAMES) {
    const result = applyTheme({ hostname: 'example.onion', userAgent: firefox, rtc: false, cookie: kept })
    assert.deepEqual(result.classes, [kept])
  }
})

test('a short non-hash on auto is a format error, not a private lookup', () => {
  assert.deepEqual(resolveLookup('not-a-hash', 'auto'), { kind: 'invalid' })
  assert.equal(resolveLookup('not-a-hash', 'private').kind, 'private')
})
