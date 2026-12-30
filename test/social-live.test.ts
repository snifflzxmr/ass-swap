import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'

const dbPath = `/tmp/social-live-${process.pid}.sqlite`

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

test('like and follow forms stay available without JavaScript and enhance in the browser', () => {
  const card = readFileSync(new URL('../src/components/social/post-card.tsx', import.meta.url), 'utf8')
  const actions = readFileSync(new URL('../src/components/social/action-forms.tsx', import.meta.url), 'utf8')
  const live = readFileSync(new URL('../src/components/social/live.tsx', import.meta.url), 'utf8')
  assert.match(card, /SocialLikeForm/)
  assert.match(actions, /method="post"/)
  assert.match(actions, /accept: 'application\/json'/)
  assert.match(actions, /social-inline-error/)
  assert.match(live, /10_000/)
  assert.match(live, /visibilityState/)
  assert.match(live, /newPosts === 1 \? 'post' : 'posts'/)
})

test('likes, follows, and live counts stay gated and update without a reload payload', { concurrency: false }, async () => {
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
    await db.socialStore()
    const alice = await register(route, 'livealice')
    const bob = await register(route, 'livebob')

    const posted = await route.POST(
      browserRequest('posts', { method: 'POST', token: alice, body: JSON.stringify({ body: 'hello live' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    const postId = String((await jsonOf(posted)).id)

    const signedOut = await route.GET(browserRequest(`live?posts=${postId}`), { params: Promise.resolve({ path: ['live'] }) })
    assert.equal(signedOut.status, 401)

    const like = await route.POST(browserRequest(`posts/${postId}/like`, { method: 'POST', token: bob, body: JSON.stringify({}) }), {
      params: Promise.resolve({ path: ['posts', postId, 'like'] })
    })
    assert.equal(like.status, 200)
    assert.equal(like.headers.get('cache-control'), 'private, no-store')
    const liked = await jsonOf(like)
    assert.equal(liked.liked, true)
    assert.equal(liked.like_count, 1)

    const follow = await route.POST(
      browserRequest('follow', { method: 'POST', token: bob, body: JSON.stringify({ username: 'livealice' }) }),
      { params: Promise.resolve({ path: ['follow'] }) }
    )
    const followed = await jsonOf(follow)
    assert.equal(followed.isFollowing, true)
    assert.equal(followed.followers, 1)

    const live = await route.GET(
      browserRequest(`live?posts=${postId}&user=livealice&feed=global&since=2000-01-01T00:00:00.000Z`, { token: bob }),
      { params: Promise.resolve({ path: ['live'] }) }
    )
    assert.equal(live.status, 200)
    assert.equal(live.headers.get('cache-control'), 'private, no-store')
    const snapshot = await jsonOf(live)
    const posts = snapshot.posts as Record<string, { liked: boolean; like_count: number }>
    assert.equal(posts[postId]?.liked, true)
    assert.equal(posts[postId]?.like_count, 1)
    const profile = snapshot.user as { followers: number; isFollowing: boolean }
    assert.equal(profile.followers, 1)
    assert.equal(profile.isFollowing, true)
    assert.equal(typeof snapshot.newPosts, 'number')
    assert.equal(typeof snapshot.unreadNotifications, 'number')
  } finally {
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
  }
})
