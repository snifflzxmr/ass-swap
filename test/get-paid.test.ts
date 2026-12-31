import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { clientMessagesForPath } from '../src/i18n/client-messages.ts'
import { markdownForPage } from '../src/lib/agent/markdown-pages.ts'
import {
  decodeGetPaidFragment,
  encodeGetPaidFragment,
  getPaidCarriesSecret,
  getPaidReady,
  getPaidShareUrl
} from '../src/lib/get-paid/request.ts'
import { parseGetPaidForm, renderGetPaidDocument } from '../src/lib/nojs/get-paid-view.ts'

const STANDARD = '44AFFq5kSiGBoZ4NMDwYtN18obc8AemS33DBLWs3H7otXft3XjrpDtQGv7SqSsaBYBb98uNbr2VBBEt7f2wfn3RVGQBEP3A'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('a payment request round-trips in the fragment and carries no secret', () => {
  const encoded = encodeGetPaidFragment({ address: STANDARD, amount: '0.25', label: 'Invoice 12' })
  const decoded = decodeGetPaidFragment(`#${encoded}`)
  assert.equal(decoded.address, STANDARD)
  assert.equal(decoded.amount, '0.25')
  assert.equal(decoded.label, 'Invoice 12')
  assert.equal(getPaidReady(decoded), true)
  const url = getPaidShareUrl('https://www.leprechaunswap.io', decoded)
  assert.equal(url.startsWith('https://www.leprechaunswap.io/get-paid#'), true)
  assert.equal(url.includes('?'), false)
  assert.equal(getPaidCarriesSecret(url), false)
  assert.equal(url.includes(STANDARD), true)
})

test('the get-paid pages stay stateless, linked, and free of request logs', async () => {
  assert.match(read('src/app/sitemap.ts'), /\/get-paid/)
  assert.match(read('src/components/footer/footer.tsx'), /requestSiteHref\('\/get-paid'\)/)
  assert.match(read('src/components/global-menu/global-menu.tsx'), /hrefFor\('\/get-paid'\)/)
  assert.match(read('src/app/get-paid/page.tsx'), /\/nojs\/get-paid/)
  assert.equal(read('src/components/get-paid/get-paid-panel.tsx').includes('console.'), false)
  assert.equal(read('src/app/nojs/get-paid/route.ts').includes('console.'), false)
  assert.equal(read('src/lib/get-paid/request.ts').includes('localStorage'), false)
  assert.match(read('src/hooks/use-url-params.ts'), /\/get-paid/)
  assert.match(read('src/components/swap/swap-recipient.tsx'), /usePaymentRequest/)
  const html = renderGetPaidDocument({ theme: 'forest', origin: 'https://www.leprechaunswap.io' })
  assert.match(html, /Get paid in Monero/)
  assert.match(html, /method="post"/)
  const form = new FormData()
  form.set('address', STANDARD)
  form.set('amount', '1.5')
  form.set('label', 'Shop')
  const parsed = parseGetPaidForm(form)
  assert.equal(parsed.error, undefined)
  const created = renderGetPaidDocument({
    theme: 'forest',
    origin: 'https://www.leprechaunswap.io',
    request: parsed.request
  })
  assert.match(created, /\/get-paid#/)
  assert.equal(created.includes('view key'), false)
  assert.match(created, /carries no secret/)
  const md = await markdownForPage('/get-paid')
  assert.match(md ?? '', /\/nojs\/get-paid/)
  const picked = clientMessagesForPath('/get-paid', {
    menu: {},
    header: {},
    onion: {},
    announcement: {},
    footer: {},
    wallet: {},
    home: {},
    common: {},
    tx: {},
    tor: {},
    install: {},
    xmr: {},
    fortune: {},
    receipt: {},
    swap: {},
    privacy: {},
    compare: {},
    getPaid: { title: 'Get paid' }
  })
  assert.equal('getPaid' in picked, true)
})
