import { renderCoinShortcodes } from './emoji'

const URL_RE = /https?:\/\/[^\s<>"'`]+/gi

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function safeHref(raw: string): string | null {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

/** Escape post text, turn whitelisted coin shortcodes into same-origin images, and link http(s) URLs. */
export function renderPostHtml(body: string): string {
  const escaped = escapeHtml(body)
  const withCoins = renderCoinShortcodes(escaped)
  return withCoins.replace(URL_RE, match => {
    const trimmed = match.replace(/[),.;!?]+$/, '')
    const trailing = match.slice(trimmed.length)
    const href = safeHref(trimmed.replaceAll('&amp;', '&'))
    if (!href) return match
    return `<a href="${escapeHtml(href)}" rel="noopener noreferrer nofollow" target="_blank">${escapeHtml(trimmed)}</a>${trailing}`
  })
}

export function clip(value: string, max: number): string {
  const text = value.replaceAll(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  return `${text.slice(0, max - 1).trimEnd()}…`
}
