import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { MONERO_NODE_LOGO_PNG, MONERO_NODE_LOGO_WEBP } from '../src/lib/monero-node'
import { sectionLogo, type SectionLogoKey } from '../src/lib/section-logos'

test('every global menu card has its own existing image', () => {
  const menu = readFileSync(new URL('../src/components/global-menu/global-menu.tsx', import.meta.url), 'utf8')
  const tiles = menu.slice(menu.indexOf('const tiles: TileProps[]'), menu.indexOf('const legal ='))
  const images = [...tiles.matchAll(/imageSrc:\s*(?:'([^']+)'|([A-Z_]+)|sectionLogo\('([A-Za-z]+)'\)\.src)/g)].map(match => {
    if (match[1]) return match[1]
    if (match[3]) return sectionLogo(match[3] as SectionLogoKey).src
    assert.equal(match[2], 'MONERO_NODE_LOGO_WEBP')
    return MONERO_NODE_LOGO_WEBP
  })
  assert.equal(images.length, 24)
  assert.equal(new Set(images).size, images.length, 'menu cards must not share an image')
  const hashes = images.map(image => {
    const file = new URL('../public' + image, import.meta.url)
    assert.ok(existsSync(file), image + ' must exist')
    return createHash('sha256').update(readFileSync(file)).digest('hex')
  })
  assert.equal(new Set(hashes).size, images.length, 'menu images must have distinct content')
  for (const kept of [sectionLogo('swap').src, MONERO_NODE_LOGO_WEBP, '/about-tile-ass.webp']) {
    assert.ok(images.includes(kept), kept)
  }
  assert.ok(menu.includes('imageFallback: MONERO_NODE_LOGO_PNG'))
  assert.ok(existsSync(new URL('../public' + MONERO_NODE_LOGO_PNG, import.meta.url)))
  assert.ok(menu.includes("imageFallback: '/about-tile-ass.png'"))
})
