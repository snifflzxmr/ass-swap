import { del, get, put } from '@vercel/blob'
import { sqlGet, sqlRun } from './db'

function blobEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim())
}

export async function putMediaBytes(id: string, bytes: Buffer, contentType: string): Promise<string> {
  if (blobEnabled()) {
    const stored = await put(`social/${id}`, bytes, {
      access: 'private',
      addRandomSuffix: false,
      contentType,
      cacheControlMaxAge: 60
    })
    return stored.pathname
  }
  await sqlRun('delete from social_media_blobs where id = ?', [id])
  await sqlRun('insert into social_media_blobs (id, bytes_b64) values (?, ?)', [id, bytes.toString('base64')])
  return `db:${id}`
}

export async function getMediaBytes(storageKey: string): Promise<Buffer | null> {
  if (storageKey.startsWith('db:')) {
    const row = await sqlGet<{ bytes_b64: string }>('select bytes_b64 from social_media_blobs where id = ?', [storageKey.slice(3)])
    return row ? Buffer.from(row.bytes_b64, 'base64') : null
  }
  if (!blobEnabled()) return null
  const result = await get(storageKey, { access: 'private' })
  if (!result?.stream) return null
  const chunks: Buffer[] = []
  const reader = result.stream.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks)
}

export async function deleteMediaBytes(storageKey: string): Promise<void> {
  if (storageKey.startsWith('db:')) {
    await sqlRun('delete from social_media_blobs where id = ?', [storageKey.slice(3)])
    return
  }
  if (blobEnabled()) await del(storageKey)
}

export async function mediaBytesExist(storageKey: string): Promise<boolean> {
  return Boolean(await getMediaBytes(storageKey))
}
