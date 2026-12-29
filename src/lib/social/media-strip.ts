import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { VIDEO_MAX_SECONDS } from './flags'
import { detectMedia, type DetectedMedia } from './media-detect'
import { SocialError } from './http'
import { remuxWebm, webmHasTitleOrTags } from './media-webm'

function run(command: string, args: string[]): Promise<{ code: number; stdout: string }> {
  return new Promise(resolve => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'] })
    let stdout = ''
    child.stdout.on('data', chunk => {
      stdout += String(chunk)
    })
    child.on('error', () => resolve({ code: 1, stdout: '' }))
    child.on('close', code => resolve({ code: code ?? 1, stdout }))
  })
}

async function stripImage(bytes: Buffer, detected: DetectedMedia): Promise<Buffer> {
  const image = sharp(bytes, { animated: detected.kind === 'gif', failOn: 'truncated' }).rotate()
  if (detected.contentType === 'image/jpeg') return image.jpeg({ quality: 86, mozjpeg: true }).toBuffer()
  if (detected.contentType === 'image/png') return image.png({ compressionLevel: 9 }).toBuffer()
  if (detected.contentType === 'image/webp') return image.webp({ quality: 86 }).toBuffer()
  return image.gif().toBuffer()
}

function readBox(bytes: Buffer, offset: number): { size: number; type: string; header: number } | null {
  if (offset + 8 > bytes.length) return null
  let size = bytes.readUInt32BE(offset)
  const type = bytes.toString('ascii', offset + 4, offset + 8)
  let header = 8
  if (size === 1) {
    if (offset + 16 > bytes.length) return null
    size = Number(bytes.readBigUInt64BE(offset + 8))
    header = 16
  } else if (size === 0) {
    size = bytes.length - offset
  }
  if (size < header || offset + size > bytes.length) return null
  return { size, type, header }
}

function stripMp4Boxes(bytes: Buffer, start: number, end: number): Buffer {
  const kept: Buffer[] = []
  let offset = start
  while (offset + 8 <= end) {
    const box = readBox(bytes, offset)
    if (!box) break
    if (box.type !== 'udta' && box.type !== 'meta' && box.type !== 'uuid') {
      if (box.type === 'moov') {
        const inner = stripMp4Boxes(bytes, offset + box.header, offset + box.size)
        const header = Buffer.alloc(8)
        header.writeUInt32BE(inner.length + 8, 0)
        header.write('moov', 4)
        kept.push(Buffer.concat([header, inner]))
      } else {
        kept.push(bytes.subarray(offset, offset + box.size))
      }
    }
    offset += box.size
  }
  return Buffer.concat(kept)
}

function mp4DurationSeconds(bytes: Buffer): number | null {
  const marker = Buffer.from('mvhd')
  const index = bytes.indexOf(marker)
  if (index < 4) return null
  const version = bytes[index + 4]
  if (version === 1) {
    if (index + 32 > bytes.length) return null
    const timescale = bytes.readUInt32BE(index + 24)
    const duration = Number(bytes.readBigUInt64BE(index + 28))
    return timescale ? duration / timescale : null
  }
  if (index + 24 > bytes.length) return null
  const timescale = bytes.readUInt32BE(index + 16)
  const duration = bytes.readUInt32BE(index + 20)
  return timescale ? duration / timescale : null
}


async function ffmpegStrip(bytes: Buffer, ext: string): Promise<Buffer | null> {
  const dir = await mkdtemp(join(tmpdir(), 'socmed-'))
  const input = join(dir, `in.${ext}`)
  const output = join(dir, `out.${ext}`)
  try {
    await writeFile(input, bytes)
    const result = await run('ffmpeg', ['-y', '-i', input, '-map_metadata', '-1', '-map_chapters', '-1', '-c', 'copy', output])
    if (result.code !== 0) return null
    return await readFile(output)
  } catch {
    return null
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

async function videoDuration(bytes: Buffer, ext: string): Promise<number | null> {
  if (ext === 'mp4') return mp4DurationSeconds(bytes)
  const dir = await mkdtemp(join(tmpdir(), 'socdur-'))
  const input = join(dir, `in.${ext}`)
  try {
    await writeFile(input, bytes)
    const result = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', input])
    const value = Number(result.stdout.trim())
    return Number.isFinite(value) ? value : null
  } catch {
    return null
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export async function assertRealImage(bytes: Buffer): Promise<DetectedMedia> {
  const detected = detectMedia(bytes)
  if (!detected || (detected.kind !== 'image' && detected.kind !== 'gif')) {
    throw new SocialError("That file isn't a valid image.", 400)
  }
  try {
    const image = sharp(bytes, { animated: detected.kind === 'gif', failOn: 'error' })
    const meta = await image.metadata()
    if (!meta.width || !meta.height || !meta.format) throw new Error('empty')
    await image.resize(1, 1).toBuffer()
  } catch (error) {
    if (error instanceof SocialError) throw error
    throw new SocialError("That file isn't a valid image.", 400)
  }
  return detected
}

export async function stripAndValidate(bytes: Buffer, detected: DetectedMedia): Promise<Buffer> {
  if (detected.kind !== 'video') {
    await assertRealImage(bytes)
    try {
      return await stripImage(bytes, detected)
    } catch {
      throw new SocialError("That file isn't a valid image.", 400)
    }
  }
  const duration = await videoDuration(bytes, detected.ext)
  if (duration != null && duration > VIDEO_MAX_SECONDS) {
    throw new SocialError('Videos must be 3 minutes or shorter.', 400)
  }
  let stripped: Buffer
  if (detected.ext === 'webm') {
    try {
      stripped = remuxWebm(bytes)
    } catch {
      throw new SocialError('That video could not be processed.', 400)
    }
    if (webmHasTitleOrTags(stripped)) throw new SocialError('That video could not be processed.', 400)
  } else {
    stripped = (await ffmpegStrip(bytes, detected.ext)) ?? stripMp4Boxes(bytes, 0, bytes.length)
  }
  if (!stripped.length) throw new SocialError('That video could not be processed.', 400)
  return stripped
}

export function jpegHasGpsExif(bytes: Buffer): boolean {
  const text = bytes.toString('latin1')
  return text.includes('GPS') || text.includes('Exif')
}
