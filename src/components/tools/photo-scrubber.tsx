'use client'

import { useEffect, useState } from 'react'
import { inspectPhoto, scrubPhotoLossless, type PhotoFinding, type PhotoKind } from '@/lib/tools/photo-meta'
import { ToolkitFileButton } from '@/components/tools/toolkit-file-button'
import { ToolkitHow } from '@/components/tools/toolkit-how'
import { ToolkitNotice } from '@/components/tools/toolkit-notice'

type Item = {
  id: string
  name: string
  kind: PhotoKind
  findings: PhotoFinding[]
  original: Uint8Array
  clean?: Uint8Array
  mime?: string
  note?: string
}

async function rewriteOriented(bytes: Uint8Array, mime: string): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy], { type: mime })
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot redraw the photo.')
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const type = mime === 'image/png' ? 'image/png' : mime === 'image/webp' ? 'image/webp' : 'image/jpeg'
  const out = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.92))
  if (!out) throw new Error('This browser could not write a clean copy.')
  return new Uint8Array(await out.arrayBuffer())
}

async function scrubOne(file: File): Promise<Item> {
  const original = new Uint8Array(await file.arrayBuffer())
  const inspect = inspectPhoto(original)
  const id = `${file.name}-${file.size}-${file.lastModified}`
  if (inspect.kind === 'unknown') {
    return { id, name: file.name, kind: inspect.kind, findings: inspect.findings, original, note: 'Use a JPEG, PNG, WebP, or HEIC file.' }
  }
  if (inspect.kind === 'heic') {
    try {
      const clean = await rewriteOriented(original, 'image/heic')
      return {
        id,
        name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
        kind: 'heic',
        findings: inspect.findings,
        original,
        clean,
        mime: 'image/jpeg',
        note: 'HEIC was decoded and rewritten as JPEG so metadata could be dropped. This browser path recompresses the image.'
      }
    } catch {
      return { id, name: file.name, kind: 'heic', findings: inspect.findings, original, note: 'This browser cannot decode HEIC. Convert it to JPEG first, or open the file in Safari.' }
    }
  }
  const stripped = scrubPhotoLossless(original)
  if ('error' in stripped) {
    return { id, name: file.name, kind: inspect.kind, findings: inspect.findings, original, note: 'Could not strip this file.' }
  }
  if (inspect.orientation !== 1) {
    const clean = await rewriteOriented(stripped.bytes, stripped.mime)
    return {
      id,
      name: file.name,
      kind: inspect.kind,
      findings: inspect.findings,
      original,
      clean,
      mime: stripped.mime,
      note: 'Orientation was baked into the pixels so the photo still displays upright. That rewrite recompresses the image.'
    }
  }
  return {
    id,
    name: file.name,
    kind: inspect.kind,
    findings: inspect.findings,
    original,
    clean: stripped.bytes,
    mime: stripped.mime,
    note: 'Metadata removed without recompressing the image.'
  }
}

function download(item: Item) {
  if (!item.clean || !item.mime) return
  const copy = new Uint8Array(item.clean.byteLength)
  copy.set(item.clean)
  const blob = new Blob([copy], { type: item.mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = item.name.replace(/(\.[^.]+)?$/, '') + '-clean' + (item.mime === 'image/png' ? '.png' : item.mime === 'image/webp' ? '.webp' : '.jpg')
  link.click()
  URL.revokeObjectURL(url)
}

export function PhotoScrubber() {
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    return () => setItems([])
  }, [])

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    setError('')
    try {
      const next: Item[] = []
      for (const file of Array.from(files)) next.push(await scrubOne(file))
      setItems(next)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not read those files.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <ToolkitNotice>
        <p>Photos stay in this browser. Nothing is uploaded. GPS, camera serials, and thumbnails are metadata: they travel with the file even when the picture looks ordinary.</p>
      </ToolkitNotice>
      <ToolkitHow
        summary={
          <p>Choose photos or drop them on the page. The browser lists GPS, camera, serial, timestamps, software, and thumbnails, then lets you download a copy with that metadata removed.</p>
        }
        details={
          <>
            <p>JPEG, PNG, and WebP are read in this tab. The scrubber drops EXIF, XMP, IPTC, comments, and similar sidecar blocks. The picture bytes are otherwise left alone when the photo is already upright.</p>
            <p>If the file stores an orientation tag, the page redraws the pixels so the clean copy still displays upright. That rewrite recompresses the image. HEIC is decoded and written as JPEG when this browser can decode it.</p>
            <p>Nothing is uploaded. A photo that has already been copied, messaged, or screenshotted may already have lost some metadata before it reaches this page.</p>
          </>
        }
      />
      <ToolkitFileButton
        label="Select photo(s)"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
        multiple
        onFiles={files => void onFiles(files)}
      />
      <div
        className="bg-modal flex min-h-36 flex-col items-center justify-center rounded-2xl border border-dashed p-6 text-center text-sm"
        onDragOver={event => event.preventDefault()}
        onDrop={event => {
          event.preventDefault()
          void onFiles(event.dataTransfer.files)
        }}
      >
        <span className="text-txt-high-contrast font-medium">Drop photos here, or use Select photo(s)</span>
        <span className="text-txt-med-contrast mt-1">JPEG, PNG, WebP. HEIC if this browser can decode it.</span>
      </div>
      {busy ? <p className="text-sm">Reading photos…</p> : null}
      {error ? (
        <p role="alert" className="text-lucian text-sm">
          {error}
        </p>
      ) : null}
      <ul className="space-y-4">
        {items.map(item => (
          <li key={item.id} className="bg-modal rounded-2xl border p-4">
            <p className="text-txt-high-contrast font-medium">{item.name}</p>
            <p className="text-txt-label-small mt-1 text-xs uppercase">{item.kind}</p>
            {item.findings.length ? (
              <ul className="mt-3 space-y-1 text-sm">
                {item.findings.map(finding => (
                  <li key={finding.label + finding.value}>
                    <span className="text-txt-label-small">{finding.label}: </span>
                    {finding.value}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm">No GPS, camera, serial, timestamp, or thumbnail metadata found.</p>
            )}
            {item.note ? <p className="text-txt-med-contrast mt-3 text-sm">{item.note}</p> : null}
            {item.clean ? (
              <button type="button" className="bg-green-default mt-3 rounded-full px-4 py-2 text-sm font-semibold text-black" onClick={() => download(item)}>
                Download clean copy
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
