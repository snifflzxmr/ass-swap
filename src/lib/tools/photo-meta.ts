export type PhotoKind = 'jpeg' | 'png' | 'webp' | 'heic' | 'unknown'

export type PhotoFinding = {
  label: string
  value: string
}

export type PhotoInspect = {
  kind: PhotoKind
  findings: PhotoFinding[]
  orientation: number
  hasMetadata: boolean
}

export type PhotoScrub = {
  kind: PhotoKind
  bytes: Uint8Array
  mime: string
  lossless: boolean
  rotated: boolean
}

const te = new TextDecoder('latin1')

function u16(bytes: Uint8Array, offset: number, le: boolean): number {
  return le ? bytes[offset]! | (bytes[offset + 1]! << 8) : (bytes[offset]! << 8) | bytes[offset + 1]!
}

function u32(bytes: Uint8Array, offset: number, le: boolean): number {
  return le
    ? (bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16) | (bytes[offset + 3]! << 24)) >>> 0
    : ((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return te.decode(bytes.subarray(offset, offset + length)).replace(/\0+$/g, '').trim()
}

function startsWithAscii(bytes: Uint8Array, prefix: string): boolean {
  if (bytes.length < prefix.length) return false
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[i] !== prefix.charCodeAt(i)) return false
  }
  return true
}

export function detectPhotoKind(bytes: Uint8Array): PhotoKind {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png'
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp'
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4).toLowerCase()
    if (brand.startsWith('hei') || brand === 'mif1' || brand === 'msf1' || brand === 'hevc') return 'heic'
  }
  return 'unknown'
}

type TiffTags = Map<number, { type: number; count: number; value: Uint8Array }>

function readIfd(tiff: Uint8Array, offset: number, le: boolean): { tags: TiffTags; next: number } | null {
  if (offset + 2 > tiff.length) return null
  const count = u16(tiff, offset, le)
  const tags: TiffTags = new Map()
  let cursor = offset + 2
  for (let i = 0; i < count; i++) {
    if (cursor + 12 > tiff.length) return null
    const tag = u16(tiff, cursor, le)
    const type = u16(tiff, cursor + 2, le)
    const n = u32(tiff, cursor + 4, le)
    const size = typeSize(type) * n
    let value: Uint8Array
    if (size <= 4) value = tiff.subarray(cursor + 8, cursor + 8 + size)
    else {
      const ptr = u32(tiff, cursor + 8, le)
      if (ptr + size > tiff.length) return null
      value = tiff.subarray(ptr, ptr + size)
    }
    tags.set(tag, { type, count: n, value })
    cursor += 12
  }
  const next = cursor + 4 <= tiff.length ? u32(tiff, cursor, le) : 0
  return { tags, next }
}

function typeSize(type: number): number {
  if (type === 1 || type === 2 || type === 7) return 1
  if (type === 3) return 2
  if (type === 4 || type === 9) return 4
  if (type === 5 || type === 10) return 8
  return 1
}

function tagString(tags: TiffTags, id: number): string | null {
  const tag = tags.get(id)
  if (!tag) return null
  if (tag.type === 2) return ascii(tag.value, 0, tag.value.length) || null
  return null
}

function tagShort(tags: TiffTags, id: number, le: boolean): number | null {
  const tag = tags.get(id)
  if (!tag || tag.value.length < 2) return null
  return u16(tag.value, 0, le)
}

function rational(bytes: Uint8Array, offset: number, le: boolean): number | null {
  if (offset + 8 > bytes.length) return null
  const num = u32(bytes, offset, le)
  const den = u32(bytes, offset + 4, le)
  if (!den) return null
  return num / den
}

function gpsCoord(tags: TiffTags, refId: number, valId: number, le: boolean): string | null {
  const ref = tagString(tags, refId)
  const tag = tags.get(valId)
  if (!ref || !tag || tag.value.length < 24) return null
  const d = rational(tag.value, 0, le)
  const m = rational(tag.value, 8, le)
  const s = rational(tag.value, 16, le)
  if (d === null || m === null || s === null) return null
  const signed = (ref === 'S' || ref === 'W' ? -1 : 1) * (d + m / 60 + s / 3600)
  return `${signed.toFixed(6)} (${ref})`
}

function parseExif(exif: Uint8Array): { findings: PhotoFinding[]; orientation: number } {
  const findings: PhotoFinding[] = []
  let tiff = exif
  if (exif.length >= 6 && ascii(exif, 0, 4) === 'Exif') tiff = exif.subarray(6)
  if (tiff.length < 8) return { findings, orientation: 1 }
  const le = tiff[0] === 0x49 && tiff[1] === 0x49
  const be = tiff[0] === 0x4d && tiff[1] === 0x4d
  if (!le && !be) return { findings, orientation: 1 }
  const ifd0off = u32(tiff, 4, le)
  const ifd0 = readIfd(tiff, ifd0off, le)
  if (!ifd0) return { findings, orientation: 1 }
  const orientation = tagShort(ifd0.tags, 0x0112, le) ?? 1
  const make = tagString(ifd0.tags, 0x010f)
  const model = tagString(ifd0.tags, 0x0110)
  const software = tagString(ifd0.tags, 0x0131)
  const datetime = tagString(ifd0.tags, 0x0132)
  if (make) findings.push({ label: 'Camera make', value: make })
  if (model) findings.push({ label: 'Camera model', value: model })
  if (software) findings.push({ label: 'Software', value: software })
  if (datetime) findings.push({ label: 'Timestamp', value: datetime })
  if (orientation !== 1) findings.push({ label: 'Orientation', value: String(orientation) })

  const exifPtr = ifd0.tags.get(0x8769)
  if (exifPtr && exifPtr.value.length >= 4) {
    const sub = readIfd(tiff, u32(exifPtr.value, 0, le), le)
    if (sub) {
      const serial = tagString(sub.tags, 0xa431) || tagString(sub.tags, 0xa435)
      const lens = tagString(sub.tags, 0xa434)
      const taken = tagString(sub.tags, 0x9003) || tagString(sub.tags, 0x9004)
      if (serial) findings.push({ label: 'Serial number', value: serial })
      if (lens) findings.push({ label: 'Lens', value: lens })
      if (taken) findings.push({ label: 'Taken at', value: taken })
    }
  }

  const gpsPtr = ifd0.tags.get(0x8825)
  if (gpsPtr && gpsPtr.value.length >= 4) {
    const gps = readIfd(tiff, u32(gpsPtr.value, 0, le), le)
    if (gps) {
      const lat = gpsCoord(gps.tags, 1, 2, le)
      const lon = gpsCoord(gps.tags, 3, 4, le)
      if (lat && lon) findings.push({ label: 'GPS', value: `${lat}, ${lon}` })
    }
  }

  if (ifd0.next) {
    const ifd1 = readIfd(tiff, ifd0.next, le)
    if (ifd1 && (ifd1.tags.has(0x0201) || ifd1.tags.has(0x0202))) {
      findings.push({ label: 'Embedded thumbnail', value: 'Present' })
    }
  }
  return { findings, orientation }
}

function jpegExif(bytes: Uint8Array): Uint8Array | null {
  let i = 2
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) break
    const marker = bytes[i + 1]!
    if (marker === 0xda || marker === 0xd9) break
    const len = (bytes[i + 2]! << 8) | bytes[i + 3]!
    if (len < 2 || i + 2 + len > bytes.length) break
    if (marker === 0xe1) {
      const payload = bytes.subarray(i + 4, i + 2 + len)
      if (payload.length >= 6 && ascii(payload, 0, 4) === 'Exif') return payload
    }
    i += 2 + len
  }
  return null
}

function pngChunks(bytes: Uint8Array): { type: string; data: Uint8Array }[] {
  const chunks: { type: string; data: Uint8Array }[] = []
  let i = 8
  while (i + 12 <= bytes.length) {
    const len = u32(bytes, i, false)
    const type = ascii(bytes, i + 4, 4)
    if (i + 12 + len > bytes.length) break
    chunks.push({ type, data: bytes.subarray(i + 8, i + 8 + len) })
    i += 12 + len
    if (type === 'IEND') break
  }
  return chunks
}

function webpChunks(bytes: Uint8Array): { type: string; data: Uint8Array }[] {
  const chunks: { type: string; data: Uint8Array }[] = []
  let i = 12
  while (i + 8 <= bytes.length) {
    const type = ascii(bytes, i, 4)
    const len = u32(bytes, i + 4, true)
    if (i + 8 + len > bytes.length) break
    chunks.push({ type, data: bytes.subarray(i + 8, i + 8 + len) })
    i += 8 + len + (len % 2)
  }
  return chunks
}

export function inspectPhoto(bytes: Uint8Array): PhotoInspect {
  const kind = detectPhotoKind(bytes)
  const findings: PhotoFinding[] = []
  let orientation = 1
  if (kind === 'jpeg') {
    const exif = jpegExif(bytes)
    if (exif) {
      const parsed = parseExif(exif)
      findings.push(...parsed.findings)
      orientation = parsed.orientation
    }
    if (jpegHasMarker(bytes, 0xed)) findings.push({ label: 'IPTC / Photoshop', value: 'Present' })
    if (jpegHasXmp(bytes)) findings.push({ label: 'XMP', value: 'Present' })
    if (jpegHasComment(bytes)) findings.push({ label: 'JPEG comment', value: 'Present' })
  } else if (kind === 'png') {
    for (const chunk of pngChunks(bytes)) {
      if (chunk.type === 'eXIf') {
        const parsed = parseExif(chunk.data)
        findings.push(...parsed.findings)
        orientation = parsed.orientation
      }
      if (chunk.type === 'tEXt' || chunk.type === 'iTXt' || chunk.type === 'zTXt') {
        findings.push({ label: 'PNG text', value: ascii(chunk.data, 0, Math.min(80, chunk.data.length)) || chunk.type })
      }
      if (chunk.type === 'tIME') findings.push({ label: 'Timestamp', value: 'PNG tIME chunk' })
    }
  } else if (kind === 'webp') {
    for (const chunk of webpChunks(bytes)) {
      if (chunk.type === 'EXIF') {
        const parsed = parseExif(chunk.data)
        findings.push(...parsed.findings)
        orientation = parsed.orientation
      }
      if (chunk.type === 'XMP ') findings.push({ label: 'XMP', value: 'Present' })
    }
  } else if (kind === 'heic') {
    findings.push({ label: 'Container', value: 'HEIC/HEIF. Metadata is stripped by decoding and rewriting in this browser when the browser can read the file.' })
  }
  return { kind, findings, orientation, hasMetadata: findings.length > 0 }
}

function jpegHasMarker(bytes: Uint8Array, marker: number): boolean {
  let i = 2
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) break
    const m = bytes[i + 1]!
    if (m === 0xda || m === 0xd9) break
    const len = (bytes[i + 2]! << 8) | bytes[i + 3]!
    if (m === marker) return true
    if (len < 2) break
    i += 2 + len
  }
  return false
}

function jpegHasXmp(bytes: Uint8Array): boolean {
  let i = 2
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) break
    const marker = bytes[i + 1]!
    if (marker === 0xda || marker === 0xd9) break
    const len = (bytes[i + 2]! << 8) | bytes[i + 3]!
    if (marker === 0xe1) {
      const payload = bytes.subarray(i + 4, i + 2 + len)
      if (startsWithAscii(payload, 'http://ns.adobe.com/xap/1.0/')) return true
    }
    if (len < 2) break
    i += 2 + len
  }
  return false
}

function jpegHasComment(bytes: Uint8Array): boolean {
  return jpegHasMarker(bytes, 0xfe)
}

function stripJpeg(bytes: Uint8Array): Uint8Array {
  const out: number[] = [0xff, 0xd8]
  let i = 2
  while (i + 1 < bytes.length) {
    if (bytes[i] !== 0xff) {
      out.push(...bytes.subarray(i))
      break
    }
    const marker = bytes[i + 1]!
    if (marker === 0xda) {
      out.push(...bytes.subarray(i))
      break
    }
    if (marker === 0xd9) {
      out.push(0xff, 0xd9)
      break
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(0xff, marker)
      i += 2
      continue
    }
    if (i + 4 > bytes.length) break
    const len = (bytes[i + 2]! << 8) | bytes[i + 3]!
    const drop = marker === 0xe1 || marker === 0xed || marker === 0xfe || (marker >= 0xe3 && marker <= 0xef)
    if (!drop) out.push(...bytes.subarray(i, i + 2 + len))
    i += 2 + len
  }
  return Uint8Array.from(out)
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const byte of bytes) {
    c ^= byte
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return (c ^ 0xffffffff) >>> 0
}

function stripPng(bytes: Uint8Array): Uint8Array {
  const keep = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'bKGD', 'pHYs', 'hIST', 'sPLT'])
  const parts: Uint8Array[] = [bytes.subarray(0, 8)]
  for (const chunk of pngChunks(bytes)) {
    if (!keep.has(chunk.type)) continue
    const block = new Uint8Array(12 + chunk.data.length)
    block[0] = (chunk.data.length >>> 24) & 0xff
    block[1] = (chunk.data.length >>> 16) & 0xff
    block[2] = (chunk.data.length >>> 8) & 0xff
    block[3] = chunk.data.length & 0xff
    block[4] = chunk.type.charCodeAt(0)
    block[5] = chunk.type.charCodeAt(1)
    block[6] = chunk.type.charCodeAt(2)
    block[7] = chunk.type.charCodeAt(3)
    block.set(chunk.data, 8)
    const crc = crc32(block.subarray(4, 8 + chunk.data.length))
    block[8 + chunk.data.length] = (crc >>> 24) & 0xff
    block[9 + chunk.data.length] = (crc >>> 16) & 0xff
    block[10 + chunk.data.length] = (crc >>> 8) & 0xff
    block[11 + chunk.data.length] = crc & 0xff
    parts.push(block)
  }
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function stripWebp(bytes: Uint8Array): Uint8Array {
  const kept: { type: string; data: Uint8Array }[] = []
  for (const chunk of webpChunks(bytes)) {
    if (chunk.type === 'EXIF' || chunk.type === 'XMP ') continue
    kept.push(chunk)
  }
  let size = 12
  for (const chunk of kept) size += 8 + chunk.data.length + (chunk.data.length % 2)
  const out = new Uint8Array(size)
  out.set(bytes.subarray(0, 12), 0)
  let i = 12
  for (const chunk of kept) {
    out[i] = chunk.type.charCodeAt(0)
    out[i + 1] = chunk.type.charCodeAt(1)
    out[i + 2] = chunk.type.charCodeAt(2)
    out[i + 3] = chunk.type.charCodeAt(3)
    out[i + 4] = chunk.data.length & 0xff
    out[i + 5] = (chunk.data.length >>> 8) & 0xff
    out[i + 6] = (chunk.data.length >>> 16) & 0xff
    out[i + 7] = (chunk.data.length >>> 24) & 0xff
    out.set(chunk.data, i + 8)
    i += 8 + chunk.data.length + (chunk.data.length % 2)
  }
  const riff = size - 8
  out[4] = riff & 0xff
  out[5] = (riff >>> 8) & 0xff
  out[6] = (riff >>> 16) & 0xff
  out[7] = (riff >>> 24) & 0xff
  return out
}

export function scrubPhotoLossless(bytes: Uint8Array): PhotoScrub | { error: string } {
  const inspect = inspectPhoto(bytes)
  if (inspect.kind === 'jpeg') {
    return { kind: 'jpeg', bytes: stripJpeg(bytes), mime: 'image/jpeg', lossless: inspect.orientation === 1, rotated: false }
  }
  if (inspect.kind === 'png') {
    return { kind: 'png', bytes: stripPng(bytes), mime: 'image/png', lossless: inspect.orientation === 1, rotated: false }
  }
  if (inspect.kind === 'webp') {
    return { kind: 'webp', bytes: stripWebp(bytes), mime: 'image/webp', lossless: inspect.orientation === 1, rotated: false }
  }
  if (inspect.kind === 'heic') return { error: 'heic-needs-rewrite' }
  return { error: 'unsupported' }
}

export function mimeForKind(kind: PhotoKind): string {
  if (kind === 'png') return 'image/png'
  if (kind === 'webp') return 'image/webp'
  if (kind === 'heic') return 'image/heic'
  return 'image/jpeg'
}
