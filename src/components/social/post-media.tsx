'use client'

import { useState } from 'react'

type Media = { id: string; kind: 'image' | 'gif' | 'video'; contentType: string; href: string; preview?: boolean }

function safeMediaHref(href: string): string {
  return href.startsWith('/api/social/media/') || href.startsWith('/api/social/preview/') ? href : ''
}

export function SocialPostMedia({ media }: { media: Media[] }) {
  const [open, setOpen] = useState<Media | null>(null)
  if (media.length === 0) return null
  return (
    <>
      <div className={`social-media-grid social-media-grid-${Math.min(media.length, 4)}`}>
        {media.map(item => {
          const href = safeMediaHref(item.href)
          if (!href) return null
          if (item.preview) {
            return (
              <div key={item.id} className="social-media-thumb social-media-locked">
                <img src={href} alt="" />
              </div>
            )
          }
          return item.kind === 'video' ? (
            <video key={item.id} className="social-media-video" src={href} controls preload="metadata" />
          ) : (
            <button key={item.id} type="button" className="social-media-thumb" onClick={() => setOpen({ ...item, href })}>
              <img src={href} alt="" />
            </button>
          )
        })}
      </div>
      <noscript>
        <ul>
          {media.map(item => {
            const href = safeMediaHref(item.href)
            if (!href) return null
            return (
              <li key={item.id}>
                <a href={href}>{item.kind === 'video' ? 'Video' : 'Image'}</a>
              </li>
            )
          })}
        </ul>
      </noscript>
      {open ? (
        <div className="social-lightbox" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <img src={safeMediaHref(open.href)} alt="" />
        </div>
      ) : null}
    </>
  )
}
