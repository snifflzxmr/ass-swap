import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'

const dbPath = `/tmp/social-mute-hide-${process.pid}.sqlite`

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

test('mute and hide settings stay gated and work without JavaScript', () => {
  const settings = readFileSync(new URL('../src/app/social/settings/page.tsx', import.meta.url), 'utf8')
  const profile = readFileSync(new URL('../src/app/social/u/[username]/page.tsx', import.meta.url), 'utf8')
  const composer = readFileSync(new URL('../src/components/social/composer.tsx', import.meta.url), 'utf8')
  assert.match(settings, /requireSocialUser/)
  assert.match(settings, /Hide 18\+ content/)
  assert.match(settings, /method="post"/)
  assert.match(profile, /Mute/)
  assert.match(composer, /Mark this post 18\+/)
})

test('mutes, muted words, and hide 18+ filter feeds and purge on ban', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousAdmins = process.env.SOCIAL_ADMINS
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  process.env.SOCIAL_ADMINS = 'muteadmin'
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    const service = await import('../src/lib/social/service.ts')
    await db.socialStore()
    const alice = await register(route, 'mutealice')
    const bob = await register(route, 'mutebob')
    const admin = await register(route, 'muteadmin')

    const signedOut = await route.POST(browserRequest('mute', { method: 'POST', body: JSON.stringify({ username: 'mutebob' }) }), {
      params: Promise.resolve({ path: ['mute'] })
    })
    assert.equal(signedOut.status, 401)

    const bobPost = await route.POST(
      browserRequest('posts', { method: 'POST', token: bob, body: JSON.stringify({ body: 'bob talks about pollen' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(bobPost.status, 200)
    const adultPost = await route.POST(
      browserRequest('posts', {
        method: 'POST',
        token: bob,
        body: JSON.stringify({ body: 'adult grove note', adult: '1' })
      }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(adultPost.status, 200)

    const aliceUser = await db.sqlGet<{
      id: string
      username: string
      pgp_public_key: string
      pgp_fingerprint: string
      bio: string
      is_banned: number
      ban_reason: string | null
      created_at: string
      hide_18plus: number | null
    }>(
      `select id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, ban_reason, created_at, hide_18plus from social_users where username = 'mutealice'`
    )
    assert.ok(aliceUser)

    const before = await service.globalTimeline(aliceUser, 1)
    assert.equal(before.posts.some(post => post.body.includes('pollen')), true)
    assert.equal(before.posts.some(post => post.body.includes('adult grove')), true)

    const mute = await route.POST(
      browserRequest('mute', { method: 'POST', token: alice, body: JSON.stringify({ username: 'mutebob' }) }),
      { params: Promise.resolve({ path: ['mute'] }) }
    )
    assert.equal(mute.status, 200)
    const mutedFeed = await service.globalTimeline(aliceUser, 1)
    assert.equal(mutedFeed.posts.some(post => post.username === 'mutebob'), false)

    const unmute = await route.POST(
      browserRequest('unmute', { method: 'POST', token: alice, body: JSON.stringify({ username: 'mutebob' }) }),
      { params: Promise.resolve({ path: ['unmute'] }) }
    )
    assert.equal(unmute.status, 200)

    const word = await route.POST(
      browserRequest('mute-word', { method: 'POST', token: alice, body: JSON.stringify({ word: 'Pollen' }) }),
      { params: Promise.resolve({ path: ['mute-word'] }) }
    )
    assert.equal(word.status, 200)
    const wordFeed = await service.globalTimeline(aliceUser, 1)
    assert.equal(wordFeed.posts.some(post => post.body.includes('pollen')), false)
    assert.equal(wordFeed.posts.some(post => post.body.includes('adult grove')), true)

    const hide = await route.POST(
      browserRequest('hide-18plus', { method: 'POST', token: alice, body: JSON.stringify({ hide: '1' }) }),
      { params: Promise.resolve({ path: ['hide-18plus'] }) }
    )
    assert.equal(hide.status, 200)
    const hiddenUser = { ...aliceUser, hide_18plus: 1 }
    const hiddenFeed = await service.globalTimeline(hiddenUser, 1)
    assert.equal(hiddenFeed.posts.some(post => post.body.includes('adult grove')), false)

    const mark = await route.POST(
      browserRequest('profile-18plus', { method: 'POST', token: bob, body: JSON.stringify({ adult: '1' }) }),
      { params: Promise.resolve({ path: ['profile-18plus'] }) }
    )
    assert.equal(mark.status, 200)

    const ban = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: admin, body: JSON.stringify({ username: 'mutealice', reason: 'spam' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(ban.status, 200)
    const leftoverWords = await db.sqlGet<{ n: number }>(
      `select count(*) as n from social_muted_words where user_id = (select id from social_users where username = 'mutealice')`
    )
    const leftoverMutes = await db.sqlGet<{ n: number }>(
      `select count(*) as n from social_mutes where user_id = (select id from social_users where username = 'mutealice')`
    )
    assert.equal(Number(leftoverWords?.n ?? 0), 0)
    assert.equal(Number(leftoverMutes?.n ?? 0), 0)
  } finally {
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
    if (previousAdmins === undefined) delete process.env.SOCIAL_ADMINS
    else process.env.SOCIAL_ADMINS = previousAdmins
  }
})
