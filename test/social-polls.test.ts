import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'
import { cleanPollOptions } from '../src/lib/social/polls.ts'

const dbPath = `/tmp/social-polls-${process.pid}.sqlite`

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

test('poll composer and vote forms work without JavaScript', () => {
  const composer = readFileSync(new URL('../src/components/social/composer.tsx', import.meta.url), 'utf8')
  const card = readFileSync(new URL('../src/components/social/poll-card.tsx', import.meta.url), 'utf8')
  assert.match(composer, /Add a poll/)
  assert.match(composer, /pollOption1/)
  assert.match(composer, /pollDuration/)
  assert.match(composer, /method="post"/)
  assert.match(card, /\/vote/)
  assert.match(card, /method="post"/)
  assert.deepEqual(cleanPollOptions([' Yes ', 'No', '', '']), ['Yes', 'No'])
  assert.throws(() => cleanPollOptions(['Only one']), /2 to 4/)
})

test('polls take one vote, hide results until vote or end, and purge on ban', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousAdmins = process.env.SOCIAL_ADMINS
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  process.env.SOCIAL_ADMINS = 'polladmin'
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    const service = await import('../src/lib/social/service.ts')
    await db.socialStore()
    const alice = await register(route, 'pollalice')
    const bob = await register(route, 'pollbob')
    const admin = await register(route, 'polladmin')

    const signedOut = await route.POST(
      browserRequest('posts/pst_missing/vote', { method: 'POST', body: JSON.stringify({ optionId: 'opt_x' }) }),
      { params: Promise.resolve({ path: ['posts', 'pst_missing', 'vote'] }) }
    )
    assert.equal(signedOut.status, 401)

    const created = await route.POST(
      browserRequest('posts', {
        method: 'POST',
        token: alice,
        body: JSON.stringify({
          body: 'Which strain?',
          pollOption1: 'Grove',
          pollOption2: 'Leaf',
          pollDuration: '1d'
        })
      }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(created.status, 200)
    const postId = String((await jsonOf(created)).id)
    const post = await service.getPost(postId)
    const aliceUser = await db.sqlGet<{
      id: string
      username: string
      pgp_public_key: string
      pgp_fingerprint: string
      bio: string
      is_banned: number
      ban_reason: string | null
      created_at: string
    }>(`select id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, ban_reason, created_at from social_users where username = 'pollalice'`)
    const bobUser = await db.sqlGet<{
      id: string
      username: string
      pgp_public_key: string
      pgp_fingerprint: string
      bio: string
      is_banned: number
      ban_reason: string | null
      created_at: string
    }>(`select id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, ban_reason, created_at from social_users where username = 'pollbob'`)
    assert.ok(post && aliceUser && bobUser)

    const [before] = await service.decoratePosts([post], bobUser)
    assert.equal(before?.poll?.showResults, false)
    assert.equal(before?.poll?.options[0]?.votes, null)
    const optionId = before?.poll?.options[0]?.id
    assert.ok(optionId)

    const voted = await route.POST(
      browserRequest(`posts/${postId}/vote`, { method: 'POST', token: bob, body: JSON.stringify({ optionId }) }),
      { params: Promise.resolve({ path: ['posts', postId, 'vote'] }) }
    )
    assert.equal(voted.status, 200)
    const voteBody = await jsonOf(voted)
    assert.equal(voteBody.showResults, true)
    assert.equal(voteBody.total, 1)

    const again = await route.POST(
      browserRequest(`posts/${postId}/vote`, { method: 'POST', token: bob, body: JSON.stringify({ optionId }) }),
      { params: Promise.resolve({ path: ['posts', postId, 'vote'] }) }
    )
    assert.equal(again.status, 400)

    const [after] = await service.decoratePosts([post], bobUser)
    assert.equal(after?.poll?.voted, true)
    assert.equal(after?.poll?.options[0]?.votes, 1)

    const [aliceView] = await service.decoratePosts([post], aliceUser)
    assert.equal(aliceView?.poll?.showResults, false)

    await db.sqlRun(`update social_polls set ends_at = ? where post_id = ?`, ['2020-01-01T00:00:00.000Z', postId])
    const [ended] = await service.decoratePosts([post], aliceUser)
    assert.equal(ended?.poll?.ended, true)
    assert.equal(ended?.poll?.showResults, true)
    const late = await route.POST(
      browserRequest(`posts/${postId}/vote`, {
        method: 'POST',
        token: alice,
        body: JSON.stringify({ optionId: ended?.poll?.options[1]?.id })
      }),
      { params: Promise.resolve({ path: ['posts', postId, 'vote'] }) }
    )
    assert.equal(late.status, 400)

    const carol = await register(route, 'pollcarol')
    const other = await route.POST(
      browserRequest('posts', {
        method: 'POST',
        token: carol,
        body: JSON.stringify({
          body: 'Keep this poll',
          pollOption1: 'Yes',
          pollOption2: 'No',
          pollDuration: '1d'
        })
      }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(other.status, 200)
    const otherId = String((await jsonOf(other)).id)
    const otherPost = await service.getPost(otherId)
    const carolUser = await db.sqlGet<{
      id: string
      username: string
      pgp_public_key: string
      pgp_fingerprint: string
      bio: string
      is_banned: number
      ban_reason: string | null
      created_at: string
    }>(`select id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, ban_reason, created_at from social_users where username = 'pollcarol'`)
    assert.ok(otherPost && carolUser)
    const [otherBefore] = await service.decoratePosts([otherPost], bobUser)
    const otherOption = otherBefore?.poll?.options[0]?.id
    assert.ok(otherOption)
    const otherVote = await route.POST(
      browserRequest(`posts/${otherId}/vote`, { method: 'POST', token: bob, body: JSON.stringify({ optionId: otherOption }) }),
      { params: Promise.resolve({ path: ['posts', otherId, 'vote'] }) }
    )
    assert.equal(otherVote.status, 200)
    await db.sqlRun(`update social_polls set ends_at = ? where post_id = ?`, ['2020-01-01T00:00:00.000Z', otherId])

    const banVoter = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: admin, body: JSON.stringify({ username: 'pollbob', reason: 'spam' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(banVoter.status, 200)
    const leftoverVotes = await db.sqlGet<{ n: number }>(`select count(*) as n from social_poll_votes where post_id = ?`, [otherId])
    assert.equal(Number(leftoverVotes?.n ?? 0), 0)
    const stored = await db.sqlGet<{ vote_count: number }>(
      `select vote_count from social_poll_options where post_id = ? and sort_index = 0`,
      [otherId]
    )
    assert.equal(Number(stored?.vote_count ?? -1), 0)
    const [recounted] = await service.decoratePosts([otherPost], carolUser)
    assert.equal(recounted?.poll?.ended, true)
    assert.equal(recounted?.poll?.total, 0)
    assert.equal(recounted?.poll?.options[0]?.votes, 0)

    const ban = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: admin, body: JSON.stringify({ username: 'pollalice', reason: 'spam' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(ban.status, 200)
    const leftover = await db.sqlGet<{ n: number }>(`select count(*) as n from social_polls where post_id = ?`, [postId])
    assert.equal(Number(leftover?.n ?? 0), 0)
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
