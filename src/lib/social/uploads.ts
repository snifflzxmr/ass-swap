import type { SocialUser } from './auth'
import { newId, sqlAll, sqlGet, sqlRun } from './db'
import {
  CHUNK_MAX_BYTES,
  IMAGE_MAX_BYTES,
  PENDING_UPLOAD_TTL_MS,
  UPLOAD_ID_RE,
  VIDEO_MAX_BYTES
} from './flags'
import { SocialError } from './http'
import { detectMedia } from './media-detect'
import { assertRealImage, stripAndValidate } from './media-strip'
import { assertUploadSize } from './media'

type UploadRow = {
  id: string
  user_id: string
  expected_bytes: number
  received_bytes: number
  status: string
  expires_at: string
}

export async function purgeExpiredUploads(): Promise<void> {
  const now = new Date().toISOString()
  const rows = await sqlAll<{ id: string }>('select id from social_uploads where expires_at < ?', [now])
  for (const row of rows) {
    await sqlRun('delete from social_upload_chunks where upload_id = ?', [row.id])
    await sqlRun('delete from social_uploads where id = ?', [row.id])
    await sqlRun('delete from social_media_blobs where id = ?', [row.id])
  }
}

export async function startUpload(user: SocialUser, expectedBytes: number): Promise<{ id: string; chunkSize: number }> {
  await purgeExpiredUploads()
  if (!Number.isFinite(expectedBytes) || expectedBytes < 12) throw new SocialError('That file could not be uploaded.', 400)
  if (expectedBytes > VIDEO_MAX_BYTES) throw new SocialError('Videos must be 10 MB or smaller.', 413)
  const id = newId('upl')
  const expires = new Date(Date.now() + PENDING_UPLOAD_TTL_MS).toISOString()
  await sqlRun(
    'insert into social_uploads (id, user_id, expected_bytes, received_bytes, status, expires_at) values (?, ?, ?, 0, ?, ?)',
    [id, user.id, Math.floor(expectedBytes), 'pending', expires]
  )
  return { id, chunkSize: CHUNK_MAX_BYTES }
}

export async function appendUploadChunk(user: SocialUser, uploadId: string, chunkIndex: number, bytes: Buffer): Promise<void> {
  if (!UPLOAD_ID_RE.test(uploadId)) throw new SocialError('Upload not found.', 404)
  if (bytes.length < 1 || bytes.length > CHUNK_MAX_BYTES) throw new SocialError('That upload chunk is too large.', 413)
  const row = await sqlGet<UploadRow>('select id, user_id, expected_bytes, received_bytes, status, expires_at from social_uploads where id = ?', [uploadId])
  if (!row || row.user_id !== user.id || row.status !== 'pending') throw new SocialError('Upload not found.', 404)
  if (row.expires_at < new Date().toISOString()) throw new SocialError('That upload expired. Choose the file again.', 400)
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex > 8) throw new SocialError('Upload not found.', 404)
  const existing = await sqlGet('select chunk_index from social_upload_chunks where upload_id = ? and chunk_index = ?', [uploadId, chunkIndex])
  if (existing) return
  if (row.received_bytes + bytes.length > row.expected_bytes) throw new SocialError('That file is larger than declared.', 400)
  await sqlRun('insert into social_upload_chunks (upload_id, chunk_index, bytes_b64) values (?, ?, ?)', [
    uploadId,
    chunkIndex,
    bytes.toString('base64')
  ])
  await sqlRun('update social_uploads set received_bytes = received_bytes + ? where id = ?', [bytes.length, uploadId])
}

export async function finishUpload(user: SocialUser, uploadId: string): Promise<{ id: string }> {
  if (!UPLOAD_ID_RE.test(uploadId)) throw new SocialError('Upload not found.', 404)
  const row = await sqlGet<UploadRow>('select id, user_id, expected_bytes, received_bytes, status, expires_at from social_uploads where id = ?', [uploadId])
  if (!row || row.user_id !== user.id) throw new SocialError('Upload not found.', 404)
  if (row.status === 'ready') return { id: uploadId }
  const chunks = await sqlAll<{ chunk_index: number; bytes_b64: string }>(
    'select chunk_index, bytes_b64 from social_upload_chunks where upload_id = ? order by chunk_index asc',
    [uploadId]
  )
  const original = Buffer.concat(chunks.map(chunk => Buffer.from(chunk.bytes_b64, 'base64')))
  if (original.length !== row.expected_bytes) throw new SocialError('The upload did not finish.', 400)
  const detected = detectMedia(original)
  if (!detected) throw new SocialError("That file isn't a valid image.", 400)
  assertUploadSize(detected.kind, original.length)
  if (detected.kind !== 'video') await assertRealImage(original)
  if (detected.kind !== 'video' && original.length > IMAGE_MAX_BYTES) {
    throw new SocialError('Images and GIFs must be 1 MB or smaller.', 413)
  }
  const stripped = await stripAndValidate(original, detected)
  await sqlRun('delete from social_media_blobs where id = ?', [uploadId])
  await sqlRun('insert into social_media_blobs (id, bytes_b64) values (?, ?)', [uploadId, stripped.toString('base64')])
  await sqlRun('delete from social_upload_chunks where upload_id = ?', [uploadId])
  await sqlRun('update social_uploads set status = ?, received_bytes = ? where id = ?', ['ready', stripped.length, uploadId])
  return { id: uploadId }
}

export async function takeReadyUpload(user: SocialUser, uploadId: string): Promise<{ bytes: Buffer; contentType: string; kind: 'image' | 'gif' | 'video' }> {
  if (!UPLOAD_ID_RE.test(uploadId)) throw new SocialError('Upload not found.', 404)
  const row = await sqlGet<UploadRow>('select id, user_id, expected_bytes, received_bytes, status, expires_at from social_uploads where id = ?', [uploadId])
  if (!row || row.user_id !== user.id || row.status !== 'ready') throw new SocialError('Upload not found.', 404)
  const storedRow = await sqlGet<{ bytes_b64: string }>('select bytes_b64 from social_media_blobs where id = ?', [uploadId])
  if (!storedRow) throw new SocialError('Upload not found.', 404)
  const stored = Buffer.from(storedRow.bytes_b64, 'base64')
  const detected = detectMedia(stored)
  if (!detected) throw new SocialError('Attachments must be JPEG, PNG, WebP, GIF, MP4, or WebM.', 400)
  await sqlRun('delete from social_media_blobs where id = ?', [uploadId])
  await sqlRun('delete from social_uploads where id = ?', [uploadId])
  return { bytes: stored, contentType: detected.contentType, kind: detected.kind }
}
