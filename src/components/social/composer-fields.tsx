'use client'

import { useEffect, useState } from 'react'

const IMAGE_MAX = 1_000_000
const VIDEO_MAX = 10_000_000
const MAX_COUNT = 4

type Preview = { url: string; kind: 'image' | 'video' }

function kindOf(file: File): 'image' | 'video' | null {
  if (file.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file.name)) return 'video'
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(file.name)) return 'image'
  return null
}

function previewUrl(file: File): string {
  const url = URL.createObjectURL(file)
  const match = /^blob:(https?:\/\/[A-Za-z0-9._:-]+\/[A-Za-z0-9-]+)$/.exec(url)
  return match ? `blob:${match[1]}` : ''
}

export function SocialComposerFields() {
  const [files, setFiles] = useState<File[]>([])
  const [previews, setPreviews] = useState<Preview[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    const next = files.map(file => ({
      url: previewUrl(file),
      kind: kindOf(file) === 'video' ? ('video' as const) : ('image' as const)
    }))
    setPreviews(next)
    return () => {
      for (const preview of next) URL.revokeObjectURL(preview.url)
    }
  }, [files])

  function apply(next: File[]) {
    if (next.length > MAX_COUNT) {
      setError('A post can have at most 4 attachments.')
      return
    }
    for (const file of next) {
      const kind = kindOf(file)
      if (!kind) {
        setError('Attachments must be JPEG, PNG, WebP, GIF, MP4, or WebM.')
        return
      }
      if (kind === 'image' && file.size > IMAGE_MAX) {
        setError('Images and GIFs must be 1 MB or smaller.')
        return
      }
      if (kind === 'video' && file.size > VIDEO_MAX) {
        setError('Videos must be 10 MB or smaller.')
        return
      }
    }
    setError('')
    setFiles(next)
  }

  return (
    <div className="social-attach">
      <label>
        Attach media
        <input
          name="media"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
          multiple
          onChange={event => apply([...(event.target.files ?? [])])}
        />
      </label>
      <p className="social-muted">Images up to 1 MB · Videos up to 10 MB</p>
      {error ? <p className="social-error">{error}</p> : null}
      {previews.length > 0 ? (
        <ul className="social-attach-previews">
          {previews.map((preview, index) => (
            <li key={preview.url}>
              {preview.url && preview.kind === 'video' ? (
                <video src={preview.url} muted preload="metadata" />
              ) : preview.url ? (
                <img src={preview.url} alt="" />
              ) : null}
              <button
                type="button"
                onClick={() => {
                  const input = document.querySelector<HTMLInputElement>('input[name="media"]')
                  const next = files.filter((_, itemIndex) => itemIndex !== index)
                  apply(next)
                  if (input) {
                    const transfer = new DataTransfer()
                    for (const file of next) transfer.items.add(file)
                    input.files = transfer.files
                  }
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
