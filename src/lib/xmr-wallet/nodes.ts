import { MONERO_NODE_ONION } from '../monero-node'
import { onionOrigin } from '../onion'

export type WalletNetwork = 'mainnet' | 'stagenet'

export type NodePreset = {
  id: string
  label: string
  uri: string
  network: WalletNetwork
  onion: boolean
}

export const MAINNET_NODE_DEFAULT = 'https://xmr-node.cakewallet.com:18081'
export const STAGENET_NODE_DEFAULT = 'https://xmr.nodely.dev:38089'

// Same-origin restricted RPC proxy on the site onion (Caddy -> 127.0.0.1:18089).
// Tor Browser sets Origin: null on cross-origin requests from .onion pages
// (network.http.referer.hideOnionSource), and monerod echoes Access-Control-Allow-Origin: null
// instead of *, which Tor Browser rejects. Serving Ass Node RPC on the site
// onion makes every wallet request same-origin (no CORS preflight, reuses the
// existing Tor circuit) and keeps wallet2 WASM happy (it strips URL path prefixes).
export const ASS_NODE_ONION_URI = onionOrigin()

// Direct Ass Node onion RPC (for CLI/GUI/Feather wallets). Kept here so any
// browser that previously stored it in localStorage is migrated to the
// same-origin site onion proxy automatically.
export const ASS_NODE_DIRECT_ONION_URI = `http://${MONERO_NODE_ONION}:18089`

export const NODE_PRESETS: readonly NodePreset[] = [
  { id: 'ass-node-tor', label: 'Ass Node (Tor)', uri: ASS_NODE_ONION_URI, network: 'mainnet', onion: true },
  { id: 'cake', label: 'Cake Wallet', uri: MAINNET_NODE_DEFAULT, network: 'mainnet', onion: false },
  { id: 'seth', label: 'Seth for Privacy', uri: 'https://node.sethforprivacy.com', network: 'mainnet', onion: false },
  {
    id: 'seth-tor',
    label: 'Seth (Tor)',
    uri: 'http://sfprpc5klzs5vyitq2mrooicgk2wcs5ho2nm3niqduvzn5o6ylaslaqd.onion:18089',
    network: 'mainnet',
    onion: true
  },
  { id: 'nodely-stagenet', label: 'Nodely stagenet', uri: STAGENET_NODE_DEFAULT, network: 'stagenet', onion: false }
]

export const NODE_STORAGE_KEY = 'leprechaun-xmr-wallet-node'

/**
 * Ass Node is the default wherever the browser can reach it: on the onion
 * mirror, served over plain HTTP by Tor Browser via the same-origin RPC proxy.
 * A clearnet HTTPS page cannot call an HTTP onion node (mixed content), so
 * there the default stays a public HTTPS node and Ass Node is offered for Tor
 * Browser users of the onion site.
 */
export function defaultNodeUri(network: WalletNetwork, hostname?: string): string {
  if (network === 'stagenet') return STAGENET_NODE_DEFAULT
  const host = hostname ?? (typeof window === 'undefined' ? '' : window.location.hostname)
  return host.endsWith('.onion') ? ASS_NODE_ONION_URI : MAINNET_NODE_DEFAULT
}

export function presetsForNetwork(network: WalletNetwork): NodePreset[] {
  return NODE_PRESETS.filter(preset => preset.network === network)
}

export function isOnionNodeUri(uri: string): boolean {
  try {
    return new URL(uri).hostname.endsWith('.onion')
  } catch {
    return uri.includes('.onion')
  }
}

export function normalizeNodeUri(uri: string): string {
  return uri.trim().replace(/\/+$/, '')
}

export function migrateStoredNodeUri(uri: string, hostname: string): string {
  const normalized = normalizeNodeUri(uri)
  if (hostname.endsWith('.onion') && normalized === ASS_NODE_DIRECT_ONION_URI) {
    return ASS_NODE_ONION_URI
  }
  return normalized
}

export function onionNodeBlockedReason(uri: string, pageProtocol: string, hostname: string): string | null {
  if (!isOnionNodeUri(uri)) return null
  const onionPage = hostname.endsWith('.onion')
  if (pageProtocol === 'https:' && !onionPage) {
    return 'Tor/onion nodes only work from a Tor-capable browser. This HTTPS page cannot reach an HTTP onion node (mixed content). Open the onion site in Tor Browser, or pick an HTTPS node.'
  }
  if (!onionPage && pageProtocol !== 'http:') {
    return 'This browser cannot reach a .onion node. Open the site in Tor Browser, or pick an HTTPS node.'
  }
  return null
}

export function readStoredNodeUri(network: WalletNetwork): string {
  if (typeof window === 'undefined') return defaultNodeUri(network)
  try {
    const raw = window.localStorage.getItem(NODE_STORAGE_KEY)
    if (!raw) return defaultNodeUri(network)
    const parsed = JSON.parse(raw) as { network?: string; uri?: string }
    if (parsed.network === network && typeof parsed.uri === 'string' && parsed.uri.trim()) {
      const migrated = migrateStoredNodeUri(parsed.uri, window.location.hostname)
      if (migrated !== normalizeNodeUri(parsed.uri)) {
        storeNodeUri(network, migrated)
      }
      return migrated
    }
  } catch {
    // Ignore a corrupt preference and fall back to the default node.
  }
  return defaultNodeUri(network)
}

export function storeNodeUri(network: WalletNetwork, uri: string): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(NODE_STORAGE_KEY, JSON.stringify({ network, uri: normalizeNodeUri(uri) }))
}
