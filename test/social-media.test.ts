import assert from 'node:assert/strict'
import test from 'node:test'
import { unlinkSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import * as openpgp from 'openpgp'
import sharp from 'sharp'
import { detectMedia } from '../src/lib/social/media-detect.ts'
import { stripAndValidate, jpegHasGpsExif } from '../src/lib/social/media-strip.ts'
import { remuxWebm, webmHasTitleOrTags } from '../src/lib/social/media-webm.ts'
import { IMAGE_MAX_BYTES, VIDEO_MAX_BYTES } from '../src/lib/social/flags.ts'

const dbPath = `/tmp/social-media-${process.pid}.sqlite`

function resetDbFiles() {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      unlinkSync(`${dbPath}${suffix}`)
    } catch {
      // Fresh file.
    }
  }
}

function browserRequest(path: string, init: RequestInit & { token?: string } = {}) {
  const headers = new Headers(init.headers)
  headers.set('origin', 'http://127.0.0.1')
  headers.set('host', '127.0.0.1')
  headers.set('sec-fetch-site', 'same-origin')
  if (init.token) headers.set('cookie', `lb_social=${init.token}`)
  if (!(init.body instanceof FormData) && init.body && !headers.has('content-type')) headers.set('content-type', 'application/json')
  headers.set('accept', 'application/json')
  return new Request(`http://127.0.0.1/api/social/${path}`, { ...init, headers })
}

async function jsonOf(response: Response) {
  return (await response.json()) as Record<string, unknown>
}

async function jpegWithGps(): Promise<Buffer> {
  return sharp({
    create: { width: 12, height: 12, channels: 3, background: '#228844' }
  })
    .jpeg()
    .withMetadata({
      exif: {
        IFD0: { Copyright: 'secret-camera' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1' }
      }
    })
    .toBuffer()
}

test('media type detection uses magic bytes and rejects markup', () => {
  assert.equal(detectMedia(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null)
  assert.equal(detectMedia(Buffer.from('<!doctype html><html></html>')), null)
  assert.equal(detectMedia(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))?.contentType, 'image/jpeg')
  assert.equal(detectMedia(Buffer.from('GIF89a............'))?.kind, 'gif')
})

test('image and video limits are 1 MB and 10 MB', () => {
  assert.equal(IMAGE_MAX_BYTES, 1_000_000)
  assert.equal(VIDEO_MAX_BYTES, 10_000_000)
})

test('GPS EXIF is stripped from images before storage', async () => {
  const original = await jpegWithGps()
  assert.equal(jpegHasGpsExif(original), true)
  const stripped = await stripAndValidate(original, { kind: 'image', contentType: 'image/jpeg', ext: 'jpg' })
  assert.equal(jpegHasGpsExif(stripped), false)
  assert.equal(stripped.includes(Buffer.from('secret-camera')), false)
})

test('uploads enforce limits, media stays session-gated, and admin delete removes storage', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousBlob = process.env.BLOB_READ_WRITE_TOKEN
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  delete process.env.BLOB_READ_WRITE_TOKEN
  process.env.BAZAAR_DB_PATH = dbPath
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    const store = await import('../src/lib/social/media-store.ts')
    await db.socialStore()

    const keys = await openpgp.generateKey({
      type: 'ecc',
      curve: 'curve25519',
      userIDs: [{ name: 'mediaalice' }],
      format: 'armored'
    })
    const start = await route.POST(
      browserRequest('auth/register/start', {
        method: 'POST',
        body: JSON.stringify({ username: 'mediaalice', pgpPublicKey: keys.publicKey })
      }),
      { params: Promise.resolve({ path: ['auth', 'register', 'start'] }) }
    )
    const issued = await jsonOf(start)
    const privateKey = await openpgp.readPrivateKey({ armoredKey: keys.privateKey })
    const decrypted = await openpgp.decrypt({
      message: await openpgp.readMessage({ armoredMessage: String(issued.encryptedChallenge) }),
      decryptionKeys: privateKey
    })
    const code = String(decrypted.data).match(/Code:\s*(\S+)/)?.[1]
    const finish = await route.POST(
      browserRequest('auth/register/finish', {
        method: 'POST',
        body: JSON.stringify({ challengeId: issued.challengeId, proof: code })
      }),
      { params: Promise.resolve({ path: ['auth', 'register', 'finish'] }) }
    )
    const token = (finish.headers.get('set-cookie') ?? '').match(/lb_social=([^;]+)/)?.[1]
    assert.ok(token)

    const tooBigImage = new FormData()
    tooBigImage.set('body', 'too big')
    const oversizedJpeg = Buffer.alloc(IMAGE_MAX_BYTES + 32, 0x11)
    oversizedJpeg[0] = 0xff
    oversizedJpeg[1] = 0xd8
    oversizedJpeg[2] = 0xff
    tooBigImage.set('media', new File([oversizedJpeg], 'photo.jpg', { type: 'image/jpeg' }))
    const imageLimit = await route.POST(browserRequest('posts', { method: 'POST', token, body: tooBigImage }), {
      params: Promise.resolve({ path: ['posts'] })
    })
    assert.equal(imageLimit.status, 413)
    assert.match(String((await jsonOf(imageLimit)).error), /1 MB/)

    const tooBigVideo = new FormData()
    tooBigVideo.set('body', 'too big video')
    const videoBytes = Buffer.alloc(VIDEO_MAX_BYTES + 1)
    videoBytes.write('ftyp', 4)
    tooBigVideo.set('media', new File([videoBytes], 'clip.mp4', { type: 'video/mp4' }))
    const videoLimit = await route.POST(browserRequest('posts', { method: 'POST', token, body: tooBigVideo }), {
      params: Promise.resolve({ path: ['posts'] })
    })
    assert.equal(videoLimit.status, 413)
    assert.match(String((await jsonOf(videoLimit)).error), /4 MB|JavaScript/)

    const hugeStart = await route.POST(
      browserRequest('uploads/start', { method: 'POST', token, body: JSON.stringify({ bytes: String(VIDEO_MAX_BYTES + 1) }) }),
      { params: Promise.resolve({ path: ['uploads', 'start'] }) }
    )
    assert.equal(hugeStart.status, 413)
    assert.match(String((await jsonOf(hugeStart)).error), /10 MB/)

    const svg = new FormData()
    svg.set('body', 'svg')
    svg.set('media', new File([Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')], 'x.svg', { type: 'image/svg+xml' }))
    const svgPost = await route.POST(browserRequest('posts', { method: 'POST', token, body: svg }), {
      params: Promise.resolve({ path: ['posts'] })
    })
    assert.equal(svgPost.status, 400)

    const photo = await jpegWithGps()
    const form = new FormData()
    form.set('body', 'clean photo')
    form.set('media', new File([photo], 'vacation.jpg', { type: 'image/jpeg' }))
    const posted = await route.POST(browserRequest('posts', { method: 'POST', token, body: form }), {
      params: Promise.resolve({ path: ['posts'] })
    })
    assert.equal(posted.status, 200)
    const postId = String((await jsonOf(posted)).id)
    const mediaRow = await db.sqlGet<{ id: string; storage_key: string }>('select id, storage_key from social_media where post_id = ?', [postId])
    assert.ok(mediaRow?.id)
    const stored = await store.getMediaBytes(mediaRow!.storage_key)
    assert.ok(stored)
    assert.equal(jpegHasGpsExif(stored!), false)

    const signedOut = await route.GET(browserRequest(`media/${mediaRow!.id}`), {
      params: Promise.resolve({ path: ['media', mediaRow!.id] })
    })
    assert.equal(signedOut.status, 401)

    const signedIn = await route.GET(browserRequest(`media/${mediaRow!.id}`, { token }), {
      params: Promise.resolve({ path: ['media', mediaRow!.id] })
    })
    assert.equal(signedIn.status, 200)
    assert.equal(signedIn.headers.get('content-type'), 'image/jpeg')
    assert.equal(signedIn.headers.get('content-disposition'), 'inline')
    assert.equal(signedIn.headers.get('x-content-type-options'), 'nosniff')
    assert.match(signedIn.headers.get('cache-control') ?? '', /private/)

    const adminKeys = await openpgp.generateKey({
      type: 'ecc',
      curve: 'curve25519',
      userIDs: [{ name: 'snifflz' }],
      format: 'armored'
    })
    const adminStart = await route.POST(
      browserRequest('auth/register/start', {
        method: 'POST',
        body: JSON.stringify({ username: 'snifflz', pgpPublicKey: adminKeys.publicKey })
      }),
      { params: Promise.resolve({ path: ['auth', 'register', 'start'] }) }
    )
    const adminIssued = await jsonOf(adminStart)
    const adminPrivate = await openpgp.readPrivateKey({ armoredKey: adminKeys.privateKey })
    const adminDecrypted = await openpgp.decrypt({
      message: await openpgp.readMessage({ armoredMessage: String(adminIssued.encryptedChallenge) }),
      decryptionKeys: adminPrivate
    })
    const adminCode = String(adminDecrypted.data).match(/Code:\s*(\S+)/)?.[1]
    const adminFinish = await route.POST(
      browserRequest('auth/register/finish', {
        method: 'POST',
        body: JSON.stringify({ challengeId: adminIssued.challengeId, proof: adminCode })
      }),
      { params: Promise.resolve({ path: ['auth', 'register', 'finish'] }) }
    )
    const adminToken = (adminFinish.headers.get('set-cookie') ?? '').match(/lb_social=([^;]+)/)?.[1]
    assert.ok(adminToken)

    const taggedPath = `/tmp/social-tagged-${process.pid}.webm`
    const made = spawnSync('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=64x64:rate=2',
      '-t',
      '1',
      '-c:v',
      'libvpx',
      '-metadata',
      'title=secret title',
      taggedPath
    ])
    assert.equal(made.status, 0)
    const clip = readFileSync(taggedPath)
    const started = await route.POST(
      browserRequest('uploads/start', { method: 'POST', token, body: JSON.stringify({ bytes: String(clip.length) }) }),
      { params: Promise.resolve({ path: ['uploads', 'start'] }) }
    )
    assert.equal(started.status, 200)
    const uploadId = String((await jsonOf(started)).id)
    const chunked = await route.POST(
      browserRequest(`uploads/${uploadId}/chunk?index=0`, {
        method: 'POST',
        token,
        headers: { 'content-type': 'application/octet-stream' },
        body: clip
      }),
      { params: Promise.resolve({ path: ['uploads', uploadId, 'chunk'] }) }
    )
    assert.equal(chunked.status, 200)
    const finished = await route.POST(
      browserRequest(`uploads/${uploadId}/finish`, { method: 'POST', token, body: JSON.stringify({}) }),
      { params: Promise.resolve({ path: ['uploads', uploadId, 'finish'] }) }
    )
    assert.equal(finished.status, 200)
    const videoPost = await route.POST(
      browserRequest('posts', { method: 'POST', token, body: JSON.stringify({ body: 'clip', mediaIds: uploadId }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(videoPost.status, 200)
    const videoPostId = String((await jsonOf(videoPost)).id)
    const videoRow = await db.sqlGet<{ id: string; storage_key: string }>('select id, storage_key from social_media where post_id = ?', [videoPostId])
    assert.ok(videoRow?.id)
    const servedVideo = await store.getMediaBytes(videoRow!.storage_key)
    assert.ok(servedVideo)
    assert.equal(servedVideo!.includes(Buffer.from('secret title')), false)

    const reported = await route.POST(
      browserRequest('report', {
        method: 'POST',
        token,
        body: JSON.stringify({ targetType: 'post', targetId: postId, reason: 'Spam or scams' })
      }),
      { params: Promise.resolve({ path: ['report'] }) }
    )
    assert.equal(reported.status, 200)

    const deleted = await route.POST(
      browserRequest('admin/delete-post', { method: 'POST', token: adminToken, body: JSON.stringify({ postId }) }),
      { params: Promise.resolve({ path: ['admin', 'delete-post'] }) }
    )
    assert.equal(deleted.status, 200)
    const openReports = await route.GET(browserRequest('admin/reports', { token: adminToken }), {
      params: Promise.resolve({ path: ['admin', 'reports'] })
    })
    const reportBody = (await jsonOf(openReports)) as { reports?: Array<{ target_id: string }> }
    assert.equal((reportBody.reports ?? []).some(report => report.target_id === postId), false)
    await db.sqlRun(
      `insert into social_reports (id, reporter_id, target_type, target_id, reason, status, created_at)
       values ('rpt_orphanedreport01', (select id from social_users where username = 'mediaalice'), 'post', 'pst_d47d528fa5f64908', 'Spam or scams', 'open', '2026-12-29T00:00:00.000Z')`
    )
    const orphanList = await route.GET(browserRequest('admin/reports', { token: adminToken }), {
      params: Promise.resolve({ path: ['admin', 'reports'] })
    })
    const orphanBody = (await jsonOf(orphanList)) as { reports?: Array<{ target_id: string }> }
    assert.equal((orphanBody.reports ?? []).some(report => report.target_id === 'pst_d47d528fa5f64908'), false)
    const orphan = await db.sqlGet<{ status: string }>('select status from social_reports where id = ?', ['rpt_orphanedreport01'])
    assert.equal(orphan?.status, 'resolved')
    assert.equal(await store.getMediaBytes(mediaRow!.storage_key), null)
    const gone = await db.sqlGet('select id from social_media where id = ?', [mediaRow!.id])
    assert.equal(gone, undefined)

    const tagged = readFileSync(taggedPath)
    assert.equal(webmHasTitleOrTags(tagged), true)
    const remuxed = remuxWebm(tagged)
    assert.equal(webmHasTitleOrTags(remuxed), false)
    assert.equal(remuxed.includes(Buffer.from('secret title')), false)
    const strippedPath = `/tmp/social-stripped-${process.pid}.webm`
    writeFileSync(strippedPath, remuxed)
    const probed = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', strippedPath])
    assert.equal(probed.status, 0)
    assert.equal(String(probed.stderr), '')
    assert.ok(Number(String(probed.stdout).trim()) > 0)

    const detected = detectMedia(tagged)
    assert.equal(detected?.ext, 'webm')
    const cleaned = await stripAndValidate(tagged, detected!)
    assert.equal(cleaned.includes(Buffer.from('secret title')), false)
  } finally {
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
    if (previousBlob === undefined) delete process.env.BLOB_READ_WRITE_TOKEN
    else process.env.BLOB_READ_WRITE_TOKEN = previousBlob
  }
})
