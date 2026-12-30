import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { detectMedia } from './media-detect'

function run(command: string, args: string[]): Promise<number> {
  return new Promise(resolve => {
    const child = spawn(command, args, { stdio: 'ignore' })
    child.on('error', () => resolve(1))
    child.on('close', code => resolve(code ?? 1))
  })
}

async function videoFrame(bytes: Buffer, ext: string): Promise<Buffer | null> {
  const dir = await mkdtemp(join(tmpdir(), 'socprev-'))
  const input = join(dir, `in.${ext}`)
  const output = join(dir, 'frame.jpg')
  try {
    await writeFile(input, bytes)
    const code = await run('ffmpeg', ['-y', '-i', input, '-frames:v', '1', '-q:v', '4', output])
    if (code !== 0) return null
    return await readFile(output)
  } catch {
    return null
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

async function fallbackPreview(): Promise<Buffer> {
  return sharp({
    create: { width: 640, height: 360, channels: 3, background: '#0c1a14' }
  })
    .jpeg({ quality: 40 })
    .blur(18)
    .toBuffer()
}

export async function blurredPreview(bytes: Buffer): Promise<Buffer> {
  const detected = detectMedia(bytes)
  let source = bytes
  if (detected?.kind === 'video') {
    source = (await videoFrame(bytes, detected.ext)) ?? (await fallbackPreview())
  }
  try {
    return await sharp(source, { pages: 1, failOn: 'truncated' })
      .rotate()
      .resize(640, 640, { fit: 'inside', withoutEnlargement: true })
      .blur(28)
      .jpeg({ quality: 42 })
      .toBuffer()
  } catch {
    return fallbackPreview()
  }
}

export function previewHref(id: string): string {
  return `/api/social/preview/${id}`
}
