'use client'

import { useState } from 'react'

type Media = { id: string; kind: 'image' | 'gif' | 'video'; contentType: string; href: string }

export function SocialPostMedia({ media }: { media: Media[] }) {
  const [open, setOpen] = useState<Media | null>(null)
  if (media.length === 0) return null
  return (
    <>
      <div className={`social-media-grid social-media-grid-${Math.min(media.length, 4)}`}>
        {media.map(item =>
          item.kind === 'video' ? (
            <video key={item.id} className="social-media-video" src={item.href} controls preload="metadata" />
          ) : (
            <button key={item.id} type="button" className="social-media-thumb" onClick={() => setOpen(item)}>
              <img src={item.href} alt="" />
            </button>
          )
        )}
      </div>
      <noscript>
        <ul>
          {media.map(item => (
            <li key={item.id}>
              <a href={item.href}>{item.kind === 'video' ? 'Video' : 'Image'}</a>
            </li>
          ))}
        </ul>
      </noscript>
      {open ? (
        <div className="social-lightbox" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <img src={open.href} alt="" />
        </div>
      ) : null}
    </>
  )
}
