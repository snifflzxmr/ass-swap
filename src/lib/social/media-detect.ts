export type DetectedMedia = {
  kind: 'image' | 'gif' | 'video'
  contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | 'video/mp4' | 'video/webm'
  ext: 'jpg' | 'png' | 'webp' | 'gif' | 'mp4' | 'webm'
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length))
}

function looksLikeMarkup(bytes: Uint8Array): boolean {
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 256)).trimStart().toLowerCase()
  return head.startsWith('<') || head.includes('<svg') || head.includes('<html') || head.includes('<!doctype')
}

export function detectMedia(bytes: Uint8Array): DetectedMedia | null {
  if (bytes.length < 12 || looksLikeMarkup(bytes)) return null
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { kind: 'image', contentType: 'image/jpeg', ext: 'jpg' }
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return { kind: 'image', contentType: 'image/png', ext: 'png' }
  }
  if (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a') {
    return { kind: 'gif', contentType: 'image/gif', ext: 'gif' }
  }
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return { kind: 'image', contentType: 'image/webp', ext: 'webp' }
  }
  if (ascii(bytes, 4, 4) === 'ftyp') {
    return { kind: 'video', contentType: 'video/mp4', ext: 'mp4' }
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { kind: 'video', contentType: 'video/webm', ext: 'webm' }
  }
  return null
}
