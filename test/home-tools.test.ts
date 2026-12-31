import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('the homepage shows the privacy tools section below the swap', () => {
  const page = read('src/app/components/swap-page.tsx')
  const tools = read('src/components/home/home-tools.tsx')
  assert.match(page, /<Swap \/>/)
  assert.ok(page.indexOf('<Swap />') < page.indexOf('<HomeTools />'))
  assert.match(tools, /ToolkitLogo/)
  assert.match(tools, /\/tools\/pgp/)
  assert.match(tools, /\/tools\/guides/)
  assert.match(tools, /\/tools\/threat-model/)
  assert.match(tools, /requestSiteHref\('\/tools'\)/)
  assert.equal(tools.includes('clover'), false)
  assert.equal(tools.includes('/tools/check'), false)
  assert.equal(tools.includes('/tools/safe'), false)
})
