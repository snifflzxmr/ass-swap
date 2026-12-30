'use client'

import { useEffect, useRef, useState } from 'react'
import { HiddenPreview } from './hidden-preview'
import { SocialAvatar } from './avatar'
import { SocialMediaSaveBar } from './media-save-bar'
import { fileLooksLikeImage } from '@/lib/social/image-file'

const MAX_BYTES = 1_000_000
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif'

function allowed(file: File): boolean {
  if (file.size > MAX_BYTES) return false
  if (file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/gif') return true
  return /\.(jpe?g|png|webp|gif)$/i.test(file.name)
}

export function SocialAvatarSettings({
  fingerprint,
  username,
  avatarUpdatedAt,
  previewName
}: {
  fingerprint: string
  username: string
  avatarUpdatedAt?: string | null
  previewName: string | null
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [gif, setGif] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [stamp, setStamp] = useState(avatarUpdatedAt ?? null)
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)

  useEffect(() => {
    return () => {
      if (imageRef.current?.src.startsWith('blob:')) URL.revokeObjectURL(imageRef.current.src)
    }
  }, [])

  function clampOffset(next: { x: number; y: number }, nextZoom = zoom) {
    const canvas = canvasRef.current
    const image = imageRef.current
    if (!canvas || !image) return next
    const size = canvas.width
    const scale = Math.max(size / image.width, size / image.height) * nextZoom
    const width = image.width * scale
    const height = image.height * scale
    const maxX = Math.max(0, (width - size) / 2)
    const maxY = Math.max(0, (height - size) / 2)
    return {
      x: Math.min(maxX, Math.max(-maxX, next.x)),
      y: Math.min(maxY, Math.max(-maxY, next.y))
    }
  }

  function draw() {
    const canvas = canvasRef.current
    const image = imageRef.current
    if (!canvas || !image) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const size = canvas.width
    ctx.fillStyle = '#06110d'
    ctx.fillRect(0, 0, size, size)
    const scale = Math.max(size / image.width, size / image.height) * zoom
    const width = image.width * scale
    const height = image.height * scale
    const clamped = clampOffset(offset)
    ctx.drawImage(image, (size - width) / 2 + clamped.x, (size - height) / 2 + clamped.y, width, height)
  }

  useEffect(() => {
    draw()
  })

  function discard() {
    setFile(null)
    setGif(false)
    setZoom(1)
    setOffset({ x: 0, y: 0 })
    setError('')
    setSaved(false)
    if (inputRef.current) inputRef.current.value = ''
    if (imageRef.current?.src.startsWith('blob:')) URL.revokeObjectURL(imageRef.current.src)
    imageRef.current = null
  }

  async function onPick(next: File | null) {
    setError('')
    setSaved(false)
    setFile(null)
    setGif(false)
    if (!next) return
    if (next.size > MAX_BYTES) {
      setError('Profile pictures must be 1 MB or smaller.')
      return
    }
    if (!allowed(next) || !(await fileLooksLikeImage(next))) {
      setError("That file isn't a valid image.")
      return
    }
    const animated = next.type === 'image/gif' || /\.gif$/i.test(next.name)
    setGif(animated)
    setFile(next)
    setZoom(1)
    setOffset({ x: 0, y: 0 })
    const url = URL.createObjectURL(next)
    const image = new Image()
    image.onload = () => {
      imageRef.current = image
      draw()
    }
    image.src = url
  }

  async function croppedBlob(): Promise<Blob> {
    if (gif && file) return file
    const canvas = canvasRef.current
    if (!canvas) throw new Error('Crop the picture first.')
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, file?.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9))
    if (!blob) throw new Error('That picture could not be cropped.')
    if (blob.size > MAX_BYTES) throw new Error('Profile pictures must be 1 MB or smaller.')
    return blob
  }

  async function save() {
    if (!file) return
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      const blob = await croppedBlob()
      if (blob.size > MAX_BYTES) throw new Error('Profile pictures must be 1 MB or smaller.')
      const data = new FormData()
      data.set('avatar', blob, gif ? 'avatar.gif' : blob.type === 'image/png' ? 'avatar.png' : 'avatar.jpg')
      if (previewName) data.set('__subdomain', previewName)
      const response = await fetch('/api/social/avatar', {
        method: 'POST',
        headers: { accept: 'application/json' },
        body: data
      })
      const payload = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) throw new Error(payload.error || 'That picture could not be saved.')
      setStamp(new Date().toISOString())
      setSaved(true)
      discard()
      setSaved(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That picture could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="social-avatar-settings">
      <div className="social-card-meta">
        <SocialAvatar fingerprint={fingerprint} username={username} avatarUpdatedAt={stamp} size={96} />
        <p className="social-muted">JPEG, PNG, WebP, or GIF. 1 MB max. Animated GIFs stay animated.</p>
      </div>
      <form action="/api/social/avatar" method="post" encType="multipart/form-data" className="social-form">
        <HiddenPreview previewName={previewName} />
        <label>
          Profile picture
          <input
            ref={inputRef}
            name="avatar"
            type="file"
            accept={ACCEPT}
            onChange={event => void onPick(event.target.files?.[0] ?? null)}
          />
        </label>
        <noscript>
          <button type="submit">Upload picture</button>
        </noscript>
      </form>
      {file && !gif ? (
        <div className="social-crop">
          <canvas
            ref={canvasRef}
            width={256}
            height={256}
            className="social-crop-canvas"
            onPointerDown={event => {
              drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y }
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={event => {
              if (!drag.current) return
              setOffset(
                clampOffset({
                  x: drag.current.ox + (event.clientX - drag.current.x),
                  y: drag.current.oy + (event.clientY - drag.current.y)
                })
              )
            }}
            onPointerUp={() => {
              drag.current = null
            }}
          />
          <label>
            Zoom
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={event => {
                const nextZoom = Number(event.target.value)
                setZoom(nextZoom)
                setOffset(current => clampOffset(current, nextZoom))
              }}
            />
          </label>
        </div>
      ) : null}
      {file && gif ? <p className="social-muted">This GIF will be stored as uploaded so the animation stays.</p> : null}
      <SocialMediaSaveBar
        canSave={Boolean(file)}
        busy={busy}
        saved={saved}
        saveLabel="Save picture"
        onSave={() => void save()}
        onCancel={discard}
      />
      {stamp ? (
        <form action="/api/social/avatar/remove" method="post" className="social-inline-form">
          <HiddenPreview previewName={previewName} />
          <button type="submit" className="social-remove-danger">
            Remove picture
          </button>
        </form>
      ) : null}
      {error ? (
        <p className="social-inline-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
