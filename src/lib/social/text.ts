import { renderCoinShortcodes } from './emoji'
import { hashtagPattern } from './hashtags'
import { mentionPattern } from './mentions'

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

function linkMentions(html: string, mentionHrefs?: Record<string, string>): string {
  return html
    .split(/(<[^>]+>)/)
    .map(part => {
      if (part.startsWith('<')) return part
      return part.replace(mentionPattern(), (match, prefix: string, handle: string) => {
        const username = handle.toLowerCase()
        const href = mentionHrefs?.[username] || `/social/u/${username}`
        return `${prefix}<a href="${escapeHtml(href)}">@${escapeHtml(handle)}</a>`
      })
    })
    .join('')
}

function linkHashtags(html: string, tagHrefs?: Record<string, string>): string {
  return html
    .split(/(<[^>]+>)/)
    .map(part => {
      if (part.startsWith('<')) return part
      return part.replace(hashtagPattern(), (match, prefix: string, raw: string) => {
        const tag = raw.toLowerCase()
        const href = tagHrefs?.[tag] || `/social/tag/${tag}`
        return `${prefix}<a href="${escapeHtml(href)}">#${escapeHtml(raw)}</a>`
      })
    })
    .join('')
}

/** Escape post text, turn whitelisted coin shortcodes into same-origin images, and link http(s) URLs, @mentions, and #tags. */
export function renderPostHtml(
  body: string,
  options?: { mentionHrefs?: Record<string, string>; tagHrefs?: Record<string, string> }
): string {
  const escaped = escapeHtml(body)
  const withCoins = renderCoinShortcodes(escaped)
  const withUrls = withCoins.replace(URL_RE, match => {
    const trimmed = match.replace(/[),.;!?]+$/, '')
    const trailing = match.slice(trimmed.length)
    const href = safeHref(trimmed.replaceAll('&amp;', '&'))
    if (!href) return match
    return `<a href="${escapeHtml(href)}" rel="noopener noreferrer nofollow" target="_blank">${escapeHtml(trimmed)}</a>${trailing}`
  })
  return linkHashtags(linkMentions(withUrls, options?.mentionHrefs), options?.tagHrefs)
}

export function clip(value: string, max: number): string {
  const text = value.replaceAll(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  return `${text.slice(0, max - 1).trimEnd()}…`
}
