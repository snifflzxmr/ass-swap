import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { COIN_EMOJIS, STONER_EMOJIS, STONER_UNICODE, coinEmoji, coinShortcodes } from '../src/lib/social/emoji.ts'
import { renderPostHtml } from '../src/lib/social/text.ts'

test('coin shortcodes render as same-origin images and unknown codes stay text', () => {
  const html = renderPostHtml('gm :xmr: and :monero: plus :btc:')
  assert.match(html, /<img class="social-emoji" src="\/networks\/xmr\.svg" alt=":xmr:"/)
  assert.match(html, /alt=":monero:"/)
  assert.match(html, /src="\/networks\/btc\.svg"/)
  assert.equal(html.includes('https://'), false)
  assert.equal(renderPostHtml('no :zec: here'), 'no :zec: here')
  assert.equal(renderPostHtml('no :zcash: here'), 'no :zcash: here')
  assert.equal(renderPostHtml('keep :notacoin:'), 'keep :notacoin:')
  assert.equal(renderPostHtml('<b>:xmr:</b>').includes('<b>'), false)
  assert.match(renderPostHtml('<b>:xmr:</b>'), /&lt;b&gt;/)
})

test('the coin whitelist starts with Monero and excludes ZEC', () => {
  assert.equal(COIN_EMOJIS[0]?.shortcode, 'xmr')
  assert.equal(COIN_EMOJIS[0]?.featured, true)
  assert.equal(coinEmoji('zec'), null)
  assert.equal(coinEmoji('zcash'), null)
  assert.equal(coinShortcodes().some(code => code.includes('zec')), false)
  const source = readFileSync(join(process.cwd(), 'src/lib/social/emoji.ts'), 'utf8')
  assert.equal(/zec|zcash/i.test(source), false)
  for (const coin of COIN_EMOJIS) {
    assert.equal(coin.src.startsWith('/networks/'), true, coin.shortcode)
    assert.equal(existsSync(join(process.cwd(), 'public', coin.src)), true, coin.src)
  }
})

test('stoner shortcodes render as same-origin webp and the tab list is complete', () => {
  const html = renderPostHtml('sesh :leaf: :joint: :420: :highaf: :goldleaf:')
  assert.match(html, /src="\/social\/emoji\/leaf\.webp" alt=":leaf:"/)
  assert.match(html, /src="\/social\/emoji\/joint\.webp"/)
  assert.match(html, /src="\/social\/emoji\/420\.webp"/)
  assert.match(html, /src="\/social\/emoji\/highaf\.webp"/)
  assert.match(html, /src="\/social\/emoji\/goldleaf\.webp"/)
  assert.equal(STONER_EMOJIS[0]?.shortcode, 'leaf')
  assert.deepEqual(
    STONER_UNICODE,
    ['🌿', '🍃', '💨', '🔥', '😶‍🌫️', '😵‍💫', '🤤', '🍕', '🍩', '🍪', '🌮', '🥤', '🛋️', '🌈', '🍄', '👽', '🛸', '🫠', '😎', '✌️', '🧪', '🕯️', '🎶', '🤥', '💤']
  )
  for (const emoji of STONER_EMOJIS) {
    assert.equal(emoji.src.startsWith('/social/emoji/'), true, emoji.shortcode)
    assert.equal(emoji.src.endsWith('.webp'), true, emoji.shortcode)
    assert.equal(existsSync(join(process.cwd(), 'public', emoji.src)), true, emoji.src)
  }
  assert.equal(coinShortcodes().includes('420'), true)
})
