export type CoinEmoji = {
  shortcode: string
  aliases: string[]
  name: string
  src: string
  featured?: boolean
}

/** Same-origin logos already shipped for the swap UI. */
export const COIN_EMOJIS: CoinEmoji[] = [
  { shortcode: 'xmr', aliases: ['monero'], name: 'Monero', src: '/networks/xmr.svg', featured: true },
  { shortcode: 'btc', aliases: ['bitcoin'], name: 'Bitcoin', src: '/networks/btc.svg' },
  { shortcode: 'eth', aliases: ['ethereum'], name: 'Ethereum', src: '/networks/eth.svg' },
  { shortcode: 'ltc', aliases: ['litecoin'], name: 'Litecoin', src: '/networks/ltc.svg' },
  { shortcode: 'rune', aliases: [], name: 'RUNE', src: '/networks/thor.svg' },
  { shortcode: 'doge', aliases: ['dogecoin'], name: 'Dogecoin', src: '/networks/doge.svg' },
  { shortcode: 'bch', aliases: [], name: 'Bitcoin Cash', src: '/networks/bch.svg' },
  { shortcode: 'sol', aliases: ['solana'], name: 'Solana', src: '/networks/sol.svg' },
  { shortcode: 'bnb', aliases: [], name: 'BNB', src: '/networks/bsc.svg' },
  { shortcode: 'avax', aliases: [], name: 'Avalanche', src: '/networks/avax.svg' },
  { shortcode: 'atom', aliases: ['cosmos'], name: 'Cosmos', src: '/networks/gaia.svg' },
  { shortcode: 'cacao', aliases: [], name: 'CACAO', src: '/networks/maya.svg' },
  { shortcode: 'dash', aliases: [], name: 'Dash', src: '/networks/dash.svg' },
  { shortcode: 'ada', aliases: ['cardano'], name: 'Cardano', src: '/networks/ada.svg' },
  { shortcode: 'trx', aliases: ['tron'], name: 'TRON', src: '/networks/tron.svg' },
  { shortcode: 'xrp', aliases: [], name: 'XRP', src: '/networks/xrp.svg' }
]

export const UNICODE_EMOJIS = ['😀', '😂', '😍', '👍', '🙏', '🔥', '🍀', '✨', '🎉', '❤️', '👀', '🤝']

export const STONER_UNICODE = ['🌿', '🍃', '💨', '🔥', '😶‍🌫️', '😵‍💫', '🤤', '🍕', '🍩', '🍪', '🌮', '🥤', '🛋️', '🌈', '🍄', '👽', '🛸', '🫠', '😎', '✌️', '🧪', '🕯️', '🎶', '🤥', '💤']

export const STONER_EMOJIS: CoinEmoji[] = [
  { shortcode: 'leaf', aliases: [], name: 'Leaf', src: '/social/emoji/leaf.webp', featured: true },
  { shortcode: 'goldleaf', aliases: [], name: 'Gold leaf', src: '/social/emoji/goldleaf.webp' },
  { shortcode: 'joint', aliases: [], name: 'Joint', src: '/social/emoji/joint.webp' },
  { shortcode: 'blunt', aliases: [], name: 'Blunt', src: '/social/emoji/blunt.webp' },
  { shortcode: 'bong', aliases: [], name: 'Bong', src: '/social/emoji/bong.webp' },
  { shortcode: 'lighter', aliases: [], name: 'Lighter', src: '/social/emoji/lighter.webp' },
  { shortcode: 'smoke', aliases: [], name: 'Smoke', src: '/social/emoji/smoke.webp' },
  { shortcode: 'munchies', aliases: [], name: 'Munchies', src: '/social/emoji/munchies.webp' },
  { shortcode: '420', aliases: [], name: '420', src: '/social/emoji/420.webp' },
  { shortcode: 'highaf', aliases: [], name: 'High', src: '/social/emoji/highaf.webp' }
]

const BY_CODE = new Map<string, CoinEmoji>()
for (const coin of [...COIN_EMOJIS, ...STONER_EMOJIS]) {
  BY_CODE.set(coin.shortcode, coin)
  for (const alias of coin.aliases) BY_CODE.set(alias, coin)
}

export function coinEmoji(code: string): CoinEmoji | null {
  return BY_CODE.get(code.trim().toLowerCase()) ?? null
}

export function coinShortcodes(): string[] {
  return [...COIN_EMOJIS, ...STONER_EMOJIS].flatMap(coin => [coin.shortcode, ...coin.aliases])
}

const SHORTCODE_RE = /:([a-z0-9]+):/gi

/** Replace only whitelisted :shortcodes: with same-origin images. Input must already be HTML-escaped. */
export function renderCoinShortcodes(escaped: string): string {
  return escaped.replace(SHORTCODE_RE, (match, code: string) => {
    const coin = coinEmoji(code)
    if (!coin) return match
    return `<img class="social-emoji" src="${coin.src}" alt="${match}" width="20" height="20">`
  })
}
