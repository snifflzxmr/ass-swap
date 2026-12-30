import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'
import sharp from 'sharp'
import { jpegHasGpsExif } from '../src/lib/social/media-strip.ts'
import { IMAGE_MAX_BYTES } from '../src/lib/social/flags.ts'

const dbPath = `/tmp/social-banner-${process.pid}.sqlite`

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
    create: { width: 900, height: 300, channels: 3, background: '#1f7a4d' }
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

test('banner settings keep a no-JS form and the new save controls', () => {
  const banner = readFileSync(new URL('../src/components/social/banner-settings.tsx', import.meta.url), 'utf8')
  const avatar = readFileSync(new URL('../src/components/social/avatar-settings.tsx', import.meta.url), 'utf8')
  const save = readFileSync(new URL('../src/components/social/media-save-bar.tsx', import.meta.url), 'utf8')
  assert.match(banner, /method="post"/)
  assert.match(banner, /Upload banner/)
  assert.match(banner, /Save banner/)
  assert.match(avatar, /Save picture/)
  assert.match(save, /Saving…/)
  assert.match(save, /Saved/)
  assert.match(save, /Cancel/)
  assert.equal(IMAGE_MAX_BYTES, 1_000_000)
})

test('banners strip GPS, stay gated, reject fake images, and purge on ban', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousBlob = process.env.BLOB_READ_WRITE_TOKEN
  const previousAdmins = process.env.SOCIAL_ADMINS
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  delete process.env.BLOB_READ_WRITE_TOKEN
  process.env.SOCIAL_ADMINS = 'banadmin'
  process.env.BAZAAR_DB_PATH = dbPath
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    await db.socialStore()
    const alice = await register(route, 'banalice')
    const admin = await register(route, 'banadmin')

    const html = Buffer.from('<!doctype html><html><body>not a banner</body></html>')
    const fake = new FormData()
    fake.set('banner', new File([html], 'fake.png', { type: 'image/png' }))
    const rejected = await route.POST(browserRequest('banner', { method: 'POST', token: alice, body: fake }), {
      params: Promise.resolve({ path: ['banner'] })
    })
    assert.equal(rejected.status, 400)
    assert.equal((await jsonOf(rejected)).error, "That file isn't a valid image.")
    const none = await db.sqlGet<{ n: number }>('select count(*) as n from social_banners')
    assert.equal(Number(none?.n ?? 0), 0)

    const original = await jpegWithGps()
    assert.equal(jpegHasGpsExif(original), true)
    const form = new FormData()
    form.set('banner', new File([original], 'banner.jpg', { type: 'image/jpeg' }))
    const saved = await route.POST(browserRequest('banner', { method: 'POST', token: alice, body: form }), {
      params: Promise.resolve({ path: ['banner'] })
    })
    assert.equal(saved.status, 200)

    const signedOut = await route.GET(browserRequest('banner/banalice?w=600'), {
      params: Promise.resolve({ path: ['banner', 'banalice'] })
    })
    assert.equal(signedOut.status, 401)

    const served = await route.GET(browserRequest('banner/banalice?w=600', { token: alice }), {
      params: Promise.resolve({ path: ['banner', 'banalice'] })
    })
    assert.equal(served.status, 200)
    assert.equal(served.headers.get('content-type'), 'image/jpeg')
    assert.equal(served.headers.get('cache-control'), 'private, no-store')
    const bytes = Buffer.from(await served.arrayBuffer())
    assert.equal(jpegHasGpsExif(bytes), false)
    const meta = await sharp(bytes).metadata()
    assert.equal(meta.width, 600)
    assert.equal(meta.height, 200)

    const tooBig = new FormData()
    const oversized = Buffer.alloc(IMAGE_MAX_BYTES + 8, 0x11)
    oversized[0] = 0xff
    oversized[1] = 0xd8
    oversized[2] = 0xff
    tooBig.set('banner', new File([oversized], 'big.jpg', { type: 'image/jpeg' }))
    const limit = await route.POST(browserRequest('banner', { method: 'POST', token: alice, body: tooBig }), {
      params: Promise.resolve({ path: ['banner'] })
    })
    assert.equal(limit.status, 413)

    const removed = await route.POST(
      browserRequest('admin/remove-banner', { method: 'POST', token: admin, body: JSON.stringify({ username: 'banalice' }) }),
      { params: Promise.resolve({ path: ['admin', 'remove-banner'] }) }
    )
    assert.equal(removed.status, 200)
    const gone = await route.GET(browserRequest('banner/banalice?w=1200', { token: alice }), {
      params: Promise.resolve({ path: ['banner', 'banalice'] })
    })
    assert.equal(gone.status, 404)

    const again = new FormData()
    again.set('banner', new File([original], 'banner.jpg', { type: 'image/jpeg' }))
    assert.equal(
      (
        await route.POST(browserRequest('banner', { method: 'POST', token: alice, body: again }), {
          params: Promise.resolve({ path: ['banner'] })
        })
      ).status,
      200
    )
    const ban = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: admin, body: JSON.stringify({ username: 'banalice', reason: 'spam' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(ban.status, 200)
    const purged = await route.GET(browserRequest('banner/banalice?w=1200', { token: admin }), {
      params: Promise.resolve({ path: ['banner', 'banalice'] })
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
