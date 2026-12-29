import assert from 'node:assert/strict'
import test from 'node:test'
import { unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'

const dbPath = `/tmp/social-mod-${process.pid}.sqlite`

function resetDbFiles() {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      unlinkSync(`${dbPath}${suffix}`)
    } catch {
      // Fresh file for this process.
    }
  }
}

function browserRequest(path: string, init: RequestInit & { token?: string } = {}) {
  const headers = new Headers(init.headers)
  headers.set('origin', 'http://127.0.0.1')
  headers.set('host', '127.0.0.1')
  headers.set('sec-fetch-site', 'same-origin')
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json')
  headers.set('accept', 'application/json')
  if (init.token) headers.set('cookie', `lb_social=${init.token}`)
  return new Request(`http://127.0.0.1/api/social/${path}`, { ...init, headers })
}

function cookieToken(response: Response): string {
  const cookie = response.headers.get('set-cookie') ?? ''
  const match = cookie.match(/lb_social=([^;]+)/)
  assert.ok(match?.[1], 'session cookie missing')
  return match[1]
}

async function jsonOf(response: Response) {
  return (await response.json()) as Record<string, unknown>
}

async function makeKey(name: string) {
  const { privateKey, publicKey } = await openpgp.generateKey({
    type: 'ecc',
    curve: 'curve25519',
    userIDs: [{ name }],
    format: 'armored'
  })
  return { publicKey, privateKeyObj: await openpgp.readPrivateKey({ armoredKey: privateKey }) }
}

async function decryptCode(privateKey: openpgp.PrivateKey, armored: string): Promise<string> {
  const decrypted = await openpgp.decrypt({
    message: await openpgp.readMessage({ armoredMessage: armored }),
    decryptionKeys: privateKey
  })
  const match = String(decrypted.data).match(/Code:\s*(\S+)/)
  assert.ok(match?.[1])
  return match[1]
}

async function register(
  route: typeof import('../src/app/api/social/[...path]/route.ts'),
  username: string,
  keys: { publicKey: string; privateKeyObj: openpgp.PrivateKey }
) {
  const start = await route.POST(
    browserRequest('auth/register/start', {
      method: 'POST',
      body: JSON.stringify({ username, pgpPublicKey: keys.publicKey })
    }),
    { params: Promise.resolve({ path: ['auth', 'register', 'start'] }) }
  )
  assert.equal(start.status, 200, await start.clone().text())
  const issued = await jsonOf(start)
  const code = await decryptCode(keys.privateKeyObj, String(issued.encryptedChallenge))
  const finish = await route.POST(
    browserRequest('auth/register/finish', {
      method: 'POST',
      body: JSON.stringify({ challengeId: issued.challengeId, proof: code })
    }),
    { params: Promise.resolve({ path: ['auth', 'register', 'finish'] }) }
  )
  assert.equal(finish.status, 200, await finish.clone().text())
  return cookieToken(finish)
}

test('social posting and moderation permissions', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    const service = await import('../src/lib/social/service.ts')
    await db.socialStore()

    const aliceKeys = await makeKey('alice')
    const snifflzKeys = await makeKey('snifflz')
    const alice = await register(route, 'alice', aliceKeys)
    const admin = await register(route, 'snifflz', snifflzKeys)

    const unauth = await route.POST(
      browserRequest('posts', { method: 'POST', body: JSON.stringify({ body: 'hello' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(unauth.status, 401)

    const posted = await route.POST(
      browserRequest('posts', { method: 'POST', token: alice, body: JSON.stringify({ body: 'gm from alice' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(posted.status, 200)
    const postId = String((await jsonOf(posted)).id)
    assert.match(postId, /^pst_/)

    const reply = await route.POST(
      browserRequest('posts', { method: 'POST', token: admin, body: JSON.stringify({ body: 'welcome', parentId: postId }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(reply.status, 200)

    const timeline = await service.globalTimeline(null, 1)
    assert.equal(timeline.posts.some(post => post.body === 'gm from alice'), true)

    const strangerDelete = await route.POST(
      browserRequest(`posts/${postId}/delete`, { method: 'POST', token: alice, body: JSON.stringify({}) }),
      { params: Promise.resolve({ path: ['posts', postId, 'delete'] }) }
    )
    assert.equal(strangerDelete.status, 200)

    const posted2 = await route.POST(
      browserRequest('posts', { method: 'POST', token: alice, body: JSON.stringify({ body: 'second post' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    const post2 = String((await jsonOf(posted2)).id)

    const nonAdminBan = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: alice, body: JSON.stringify({ username: 'snifflz', reason: 'nope' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(nonAdminBan.status, 403)

    const adminDelete = await route.POST(
      browserRequest('admin/delete-post', { method: 'POST', token: admin, body: JSON.stringify({ postId: post2 }) }),
      { params: Promise.resolve({ path: ['admin', 'delete-post'] }) }
    )
    assert.equal(adminDelete.status, 200)
    const gone = await service.getPost(post2)
    assert.ok(gone?.deleted_at)

    const report = await route.POST(
      browserRequest('report', {
        method: 'POST',
        token: admin,
        body: JSON.stringify({ targetType: 'profile', targetId: 'alice', reason: 'Spam or scams' })
      }),
      { params: Promise.resolve({ path: ['report'] }) }
    )
    assert.equal(report.status, 200)

    const ban = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: admin, body: JSON.stringify({ username: 'alice', reason: 'spam' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(ban.status, 200)

    const bannedPost = await route.POST(
      browserRequest('posts', { method: 'POST', token: alice, body: JSON.stringify({ body: 'should fail' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(bannedPost.status, 401)
  } finally {
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
  }
})
