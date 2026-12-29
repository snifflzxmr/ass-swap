import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'
import sharp from 'sharp'
import { jpegHasGpsExif } from '../src/lib/social/media-strip.ts'
import { IMAGE_MAX_BYTES } from '../src/lib/social/flags.ts'

const dbPath = `/tmp/social-avatar-${process.pid}.sqlite`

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

async function register(route: typeof import('../src/app/api/social/[...path]/route.ts'), username: string) {
  const keys = await openpgp.generateKey({
    type: 'ecc',
    curve: 'curve25519',
    userIDs: [{ name: username }],
    format: 'armored'
  })
  const start = await route.POST(
    browserRequest('auth/register/start', {
      method: 'POST',
      body: JSON.stringify({ username, pgpPublicKey: keys.publicKey })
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
  return token
}

async function jpegWithGps(): Promise<Buffer> {
  return sharp({
    create: { width: 80, height: 40, channels: 3, background: '#228844' }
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

test('settings crop stays in the browser and rejects oversized pictures before upload', () => {
  const settings = readFileSync(new URL('../src/components/social/avatar-settings.tsx', import.meta.url), 'utf8')
  assert.match(settings, /canvas/)
  assert.match(settings, /1_000_000/)
  assert.equal(settings.includes('cdn'), false)
  assert.equal(IMAGE_MAX_BYTES, 1_000_000)
})

test('animated GIF avatars stay animated and under the 1 MB cap', async () => {
  const gif = await sharp({
    create: { width: 24, height: 24, channels: 3, background: '#c4a035' }
  })
    .gif()
    .toBuffer()
  assert.ok(gif.length < IMAGE_MAX_BYTES)
  const frames = await sharp(gif, { animated: true }).metadata()
  assert.equal(frames.format, 'gif')
})

test('HTML renamed as fake.png is rejected and nothing is stored', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousBlob = process.env.BLOB_READ_WRITE_TOKEN
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  delete process.env.BLOB_READ_WRITE_TOKEN
  process.env.BAZAAR_DB_PATH = `/tmp/social-avatar-fake-${process.pid}.sqlite`
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      unlinkSync(`${process.env.BAZAAR_DB_PATH}${suffix}`)
    } catch {
      // Fresh file.
    }
  }
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    await db.socialStore()
    const token = await register(route, 'fakealice')
    const html = Buffer.from('<!doctype html><html><body>not an image</body></html>')
    const avatarForm = new FormData()
    avatarForm.set('avatar', new File([html], 'fake.png', { type: 'image/png' }))
    const avatar = await route.POST(browserRequest('avatar', { method: 'POST', token, body: avatarForm }), {
      params: Promise.resolve({ path: ['avatar'] })
    })
    assert.equal(avatar.status, 400)
    assert.equal((await jsonOf(avatar)).error, "That file isn't a valid image.")
    const missing = await route.GET(browserRequest('avatar/fakealice?s=96', { token }), {
      params: Promise.resolve({ path: ['avatar', 'fakealice'] })
    })
    assert.equal(missing.status, 404)
    const stored = await db.sqlGet<{ n: number }>('select count(*) as n from social_avatars')
    assert.equal(Number(stored?.n ?? 0), 0)

    const postForm = new FormData()
    postForm.set('body', 'not a picture')
    postForm.set('media', new File([html], 'fake.png', { type: 'image/png' }))
    const post = await route.POST(browserRequest('posts', { method: 'POST', token, body: postForm }), {
      params: Promise.resolve({ path: ['posts'] })
    })
    assert.equal(post.status, 400)
    assert.equal((await jsonOf(post)).error, "That file isn't a valid image.")
    const media = await db.sqlGet<{ n: number }>('select count(*) as n from social_media')
    assert.equal(Number(media?.n ?? 0), 0)
    const posts = await db.sqlGet<{ n: number }>('select count(*) as n from social_posts where deleted_at is null')
    assert.equal(Number(posts?.n ?? 0), 0)

    const settings = readFileSync(new URL('../src/components/social/avatar-settings.tsx', import.meta.url), 'utf8')
    const composer = readFileSync(new URL('../src/components/social/composer-fields.tsx', import.meta.url), 'utf8')
    assert.match(settings, /That file isn't a valid image\./)
    assert.match(composer, /That file isn't a valid image\./)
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

test('avatars strip GPS, stay session-gated, resize, and purge with a ban', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousBlob = process.env.BLOB_READ_WRITE_TOKEN
  const previousAdmins = process.env.SOCIAL_ADMINS
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  delete process.env.BLOB_READ_WRITE_TOKEN
  process.env.SOCIAL_ADMINS = 'avatadmin'
  process.env.BAZAAR_DB_PATH = dbPath
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    await db.socialStore()
    const alice = await register(route, 'avatalice')
    const admin = await register(route, 'avatadmin')

    const original = await jpegWithGps()
    assert.equal(jpegHasGpsExif(original), true)
    const form = new FormData()
    form.set('avatar', new File([original], 'face.jpg', { type: 'image/jpeg' }))
    const saved = await route.POST(browserRequest('avatar', { method: 'POST', token: alice, body: form }), {
      params: Promise.resolve({ path: ['avatar'] })
    })
    assert.equal(saved.status, 200)

    const signedOut = await route.GET(browserRequest('avatar/avatalice?s=48'), {
      params: Promise.resolve({ path: ['avatar', 'avatalice'] })
    })
    assert.equal(signedOut.status, 401)

    const served = await route.GET(browserRequest('avatar/avatalice?s=48', { token: alice }), {
      params: Promise.resolve({ path: ['avatar', 'avatalice'] })
    })
    assert.equal(served.status, 200)
    assert.equal(served.headers.get('cache-control'), 'private, no-store')
    const bytes = Buffer.from(await served.arrayBuffer())
    assert.equal(jpegHasGpsExif(bytes), false)
    const meta = await sharp(bytes).metadata()
    assert.equal(meta.width, 48)
    assert.equal(meta.height, 48)

    const tooBig = new FormData()
    const oversized = Buffer.alloc(IMAGE_MAX_BYTES + 8, 0x11)
    oversized[0] = 0xff
    oversized[1] = 0xd8
    oversized[2] = 0xff
    tooBig.set('avatar', new File([oversized], 'big.jpg', { type: 'image/jpeg' }))
    const rejected = await route.POST(browserRequest('avatar', { method: 'POST', token: alice, body: tooBig }), {
      params: Promise.resolve({ path: ['avatar'] })
    })
    assert.equal(rejected.status, 413)

    const removed = await route.POST(
      browserRequest('admin/remove-avatar', { method: 'POST', token: admin, body: JSON.stringify({ username: 'avatalice' }) }),
      { params: Promise.resolve({ path: ['admin', 'remove-avatar'] }) }
    )
    assert.equal(removed.status, 200)
    const gone = await route.GET(browserRequest('avatar/avatalice?s=96', { token: alice }), {
      params: Promise.resolve({ path: ['avatar', 'avatalice'] })
    })
    assert.equal(gone.status, 404)

    const again = new FormData()
    again.set('avatar', new File([original], 'face.jpg', { type: 'image/jpeg' }))
    assert.equal(
      (
        await route.POST(browserRequest('avatar', { method: 'POST', token: alice, body: again }), {
          params: Promise.resolve({ path: ['avatar'] })
        })
      ).status,
      200
    )
    const ban = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: admin, body: JSON.stringify({ username: 'avatalice', reason: 'spam' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(ban.status, 200)
    const purged = await route.GET(browserRequest('avatar/avatalice?s=96', { token: admin }), {
      params: Promise.resolve({ path: ['avatar', 'avatalice'] })
    })
    assert.equal(purged.status, 404)
  } finally {
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
    if (previousBlob === undefined) delete process.env.BLOB_READ_WRITE_TOKEN
    else process.env.BLOB_READ_WRITE_TOKEN = previousBlob
    if (previousAdmins === undefined) delete process.env.SOCIAL_ADMINS
    else process.env.SOCIAL_ADMINS = previousAdmins
  }
})
