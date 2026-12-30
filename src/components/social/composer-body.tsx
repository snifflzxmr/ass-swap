'use client'

import { useMemo, useRef, useState } from 'react'
import { COIN_EMOJIS, STONER_EMOJIS, STONER_UNICODE, UNICODE_EMOJIS, coinShortcodes } from '@/lib/social/emoji'

const CHEATSHEET = [...COIN_EMOJIS, ...STONER_EMOJIS].map(coin => `:${coin.shortcode}:`).join(' ')

export function SocialComposerBody({
  reply,
  quote = false,
  edit = false,
  defaultBody = ''
}: {
  reply: boolean
  quote?: boolean
  edit?: boolean
  defaultBody?: string
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'coins' | 'stoner' | 'emoji'>('coins')
  const [query, setQuery] = useState('')

  const suggestions = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return []
    return coinShortcodes()
      .filter(code => code.startsWith(needle))
      .slice(0, 6)
  }, [query])

  function insert(text: string) {
    const field = area.current
    if (!field) return
    const start = field.selectionStart ?? field.value.length
    const end = field.selectionEnd ?? field.value.length
    const next = `${field.value.slice(0, start)}${text}${field.value.slice(end)}`
    if (next.length > 500) return
    field.value = next
    const cursor = start + text.length
    field.focus()
    field.setSelectionRange(cursor, cursor)
    setQuery('')
  }

  function replaceTypedShortcode(code: string) {
    const field = area.current
    if (!field) return
    const cursor = field.selectionStart ?? field.value.length
    const before = field.value.slice(0, cursor)
    const match = before.match(/:([a-z0-9]*)$/i)
    if (!match) {
      insert(`:${code}:`)
      return
    }
    const start = cursor - match[0].length
    const next = `${field.value.slice(0, start)}:${code}:${field.value.slice(cursor)}`
    if (next.length > 500) return
    field.value = next
    const caret = start + code.length + 2
    field.focus()
    field.setSelectionRange(caret, caret)
    setQuery('')
  }

  return (
    <div className="social-compose-body">
      <label>
        {edit ? 'Edit' : reply ? 'Reply' : quote ? 'Quote' : 'Post'}
        <textarea
          ref={area}
          name="body"
          maxLength={500}
          rows={4}
          defaultValue={defaultBody}
          placeholder="Up to 500 characters. Text, links, and media."
          onChange={event => {
            const cursor = event.target.selectionStart ?? event.target.value.length
            const match = event.target.value.slice(0, cursor).match(/:([a-z0-9]*)$/i)
            setQuery(match ? match[1] : '')
          }}
        />
      </label>
      <div className="social-emoji-bar">
        <button type="button" className="social-emoji-toggle" onClick={() => setOpen(value => !value)} aria-expanded={open}>
          Emoji
        </button>
        {suggestions.length > 0 ? (
          <ul className="social-emoji-suggest">
            {suggestions.map(code => (
              <li key={code}>
                <button type="button" onClick={() => replaceTypedShortcode(code)}>
                  :{code}:
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {open ? (
        <div className="social-emoji-picker">
          <div className="social-emoji-tabs">
            <button type="button" aria-pressed={tab === 'coins'} onClick={() => setTab('coins')}>
              Coins
            </button>
            <button type="button" aria-pressed={tab === 'stoner'} onClick={() => setTab('stoner')}>
              Stoner
            </button>
            <button type="button" aria-pressed={tab === 'emoji'} onClick={() => setTab('emoji')}>
              Emoji
            </button>
          </div>
          {tab === 'coins' ? (
            <div className="social-emoji-grid">
              {COIN_EMOJIS.map(coin => (
                <button
                  key={coin.shortcode}
                  type="button"
                  className={coin.featured ? 'social-emoji-coin social-emoji-featured' : 'social-emoji-coin'}
                  title={`:${coin.shortcode}:`}
                  onClick={() => insert(`:${coin.shortcode}:`)}
                >
                  <img src={coin.src} alt="" width={28} height={28} />
                  <span>{coin.name}</span>
                </button>
              ))}
            </div>
          ) : tab === 'stoner' ? (
            <div className="social-emoji-grid">
              {STONER_EMOJIS.map(coin => (
                <button
                  key={coin.shortcode}
                  type="button"
                  className={coin.featured ? 'social-emoji-coin social-emoji-featured' : 'social-emoji-coin'}
                  title={`:${coin.shortcode}:`}
                  onClick={() => insert(`:${coin.shortcode}:`)}
                >
                  <img src={coin.src} alt="" width={28} height={28} />
                  <span>{coin.name}</span>
                </button>
              ))}
              {STONER_UNICODE.map(emoji => (
                <button key={emoji} type="button" className="social-emoji-unicode" onClick={() => insert(emoji)}>
                  {emoji}
                </button>
              ))}
            </div>
          ) : (
            <div className="social-emoji-grid">
              {UNICODE_EMOJIS.map(emoji => (
                <button key={emoji} type="button" className="social-emoji-unicode" onClick={() => insert(emoji)}>
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}
      <noscript>
        <p className="social-muted">Shortcodes: {CHEATSHEET}. :monero: is the same as :xmr:.</p>
      </noscript>
    </div>
  )
}
