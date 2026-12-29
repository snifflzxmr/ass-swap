'use client'

import { useEffect, useRef, useState } from 'react'

const IMAGE_MAX = 1_000_000
const VIDEO_MAX = 10_000_000
const MAX_COUNT = 4
const CHUNK = 3_000_000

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

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string }
    if (data.error) return data.error
  } catch {
    // The site error is shown below.
  }
  return 'That upload could not be finished.'
}

async function uploadFile(file: File): Promise<string> {
  const start = await fetch('/api/social/uploads/start', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ bytes: String(file.size) })
  })
  if (!start.ok) throw new Error(await readError(start))
  const issued = (await start.json()) as { id?: string; chunkSize?: number }
  if (!issued.id) throw new Error('That upload could not be finished.')
  const chunkSize = issued.chunkSize && issued.chunkSize > 0 ? issued.chunkSize : CHUNK
  let index = 0
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const chunk = file.slice(offset, offset + chunkSize)
    const sent = await fetch(`/api/social/uploads/${issued.id}/chunk?index=${index}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', accept: 'application/json' },
      body: chunk
    })
    if (!sent.ok) throw new Error(await readError(sent))
    index += 1
  }
  const finish = await fetch(`/api/social/uploads/${issued.id}/finish`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: '{}'
  })
  if (!finish.ok) throw new Error(await readError(finish))
  return issued.id
}

export function SocialComposerFields() {
  const root = useRef<HTMLDivElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [previews, setPreviews] = useState<Preview[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [invalid, setInvalid] = useState(false)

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

  useEffect(() => {
    const input = root.current?.querySelector<HTMLInputElement>('input[type="file"]')
    if (input) input.removeAttribute('name')
  }, [])

  useEffect(() => {
    const form = root.current?.closest('form')
    if (!form) return
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')
    if (button) button.disabled = busy || invalid
    const onSubmit = (event: SubmitEvent) => {
      const input = root.current?.querySelector<HTMLInputElement>('input[type="file"]')
      if (input) input.removeAttribute('name')
      if (invalid || busy) {
        event.preventDefault()
        return
      }
      if (files.length === 0) return
      event.preventDefault()
      void (async () => {
        setBusy(true)
        setError('')
        try {
          const ids: string[] = []
          for (const file of files) ids.push(await uploadFile(file))
          const data = new FormData(form)
          data.delete('media')
          data.set('mediaIds', ids.join(','))
          const response = await fetch(form.action, {
            method: 'POST',
            headers: { accept: 'application/json' },
            body: data
          })
          if (!response.ok) throw new Error(await readError(response))
          const next = String(data.get('next') || '/social')
          window.location.assign(next.startsWith('/') ? next : '/social')
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : 'That upload could not be finished.')
          setBusy(false)
        }
      })()
    }
    form.addEventListener('submit', onSubmit)
    return () => form.removeEventListener('submit', onSubmit)
  }, [files, busy, invalid])

  function clearInput() {
    const input = root.current?.querySelector<HTMLInputElement>('input[type="file"]')
    if (input) input.value = ''
  }

  async function fileLooksLikeImage(file: File): Promise<boolean> {
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
    const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
    const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47
    const gif = head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46
    const webp = head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
    if (!jpeg && !png && !gif && !webp) return false
    try {
      const bitmap = await createImageBitmap(file)
      const ok = bitmap.width > 0 && bitmap.height > 0
      bitmap.close()
      return ok
    } catch {
      return false
    }
  }

  async function apply(next: File[]) {
    if (next.length > MAX_COUNT) {
      setError('A post can have at most 4 attachments.')
      setInvalid(true)
      setFiles([])
      clearInput()
      return
    }
    for (const file of next) {
      const kind = kindOf(file)
      if (!kind) {
        setError('Attachments must be JPEG, PNG, WebP, GIF, MP4, or WebM.')
        setInvalid(true)
        setFiles([])
        clearInput()
        return
      }
      if (kind === 'image' && !(await fileLooksLikeImage(file))) {
        setError("That file isn't a valid image.")
        setInvalid(true)
        setFiles([])
        clearInput()
        return
      }
      if (kind === 'image' && file.size > IMAGE_MAX) {
        setError('Images and GIFs must be 1 MB or smaller.')
        setInvalid(true)
        setFiles([])
        clearInput()
        return
      }
      if (kind === 'video' && file.size > VIDEO_MAX) {
        setError('Videos must be 10 MB or smaller.')
        setInvalid(true)
        setFiles([])
        clearInput()
        return
      }
    }
    setError('')
    setInvalid(false)
    setFiles(next)
  }

  return (
    <div className="social-attach" ref={root}>
      <label>
        Attach media
        <input
          name="media"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
          multiple
          onChange={event => void apply([...(event.target.files ?? [])])}
        />
      </label>
      <p className="social-muted">Images up to 1 MB · Videos up to 10 MB</p>
      <noscript>
        <p className="social-muted">Without JavaScript, each upload must stay under 4 MB. Larger videos need JavaScript.</p>
      </noscript>
      {error ? <p className="social-error">{error}</p> : null}
      {busy ? <p className="social-muted">Uploading…</p> : null}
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
                  const input = root.current?.querySelector<HTMLInputElement>('input[type="file"]')
                  const next = files.filter((_, itemIndex) => itemIndex !== index)
                  void apply(next)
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
