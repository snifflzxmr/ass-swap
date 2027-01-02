import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { MONERO_EXPLORER_ONION, MONERO_EXPLORER_OPEN_HINT, MONERO_EXPLORER_URL } from '../src/lib/monero-explorer.ts'

const ROOT = new URL('..', import.meta.url)

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else out.push(path)
  }
  return out
}

test('the explorer onion lives in one constant and points at the owner URL', () => {
  assert.equal(MONERO_EXPLORER_ONION, 'eye3kdszj7mdm5xftmhtpiqhdiuiovlbs3i7coch4a6blhbjzfkaisid.onion')
  assert.equal(MONERO_EXPLORER_URL, 'http://eye3kdszj7mdm5xftmhtpiqhdiuiovlbs3i7coch4a6blhbjzfkaisid.onion/')
  assert.equal(MONERO_EXPLORER_OPEN_HINT, 'Open in Tor Browser')
  const hits = walk(new URL('./src', ROOT).pathname).filter(path => readFileSync(path, 'utf8').includes(MONERO_EXPLORER_ONION))
  assert.deepEqual(
    hits.map(path => path.slice(path.indexOf('/src/'))),
    ['/src/lib/monero-explorer.ts']
  )
})

test('the menu tile, footer, and no-JavaScript pages link the explorer', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const menu = read('src/components/global-menu/global-menu.tsx')
  const footer = read('src/components/footer/footer.tsx')
  const nojs = read('src/lib/nojs/html.ts')
  const header = read('src/components/header/header.tsx')
  const messages = JSON.parse(read('src/i18n/messages/en.json'))

  assert.equal(messages.menu.explorer, 'Ass Explorer')
  assert.equal(messages.menu.explorerDetail, 'Monero block explorer on our own node (Tor)')
  assert.equal(messages.footer.explorer, 'Ass Explorer')
  assert.equal(messages.onion.open, 'Open in Tor Browser')

  assert.match(menu, /MONERO_EXPLORER_URL/)
  assert.match(menu, /t\('explorer'\)/)
  assert.doesNotMatch(menu, /t\('explorerDetail'\)/)
  assert.match(menu, /\/explorer\/ass-explorer-logo-256\.webp/)
  assert.match(menu, /torBadge/)
  assert.match(menu, /target=\{external \? '_blank'/)
  assert.match(menu, /rel=\{external \? 'noopener noreferrer'/)
  assert.match(menu, /title=\{title\}/)

  assert.match(footer, /MONERO_EXPLORER_URL/)
  assert.match(footer, /t\('explorer'\)/)
  assert.match(footer, /target="_blank"/)
  assert.match(footer, /rel="noopener noreferrer"/)
  assert.match(footer, /MONERO_EXPLORER_OPEN_HINT/)

  assert.match(nojs, /MONERO_EXPLORER_URL/)
  assert.match(nojs, /Explorer/)
  assert.match(nojs, /target="_blank"/)
  assert.match(nojs, /rel="noopener noreferrer"/)
  assert.match(nojs, /MONERO_EXPLORER_OPEN_HINT/)

  // Mobile header already carries the theme toggle, Telegram pill, and onion button.
  assert.equal(header.includes('MONERO_EXPLORER'), false)
  assert.match(header, /OnionSiteButton/)
  assert.match(header, /ThemeSwitchButton/)
  assert.match(header, /TelegramSupportButton/)
})
