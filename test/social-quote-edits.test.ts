import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'
import { withinEditWindow } from '../src/lib/social/edits.ts'
import { EDIT_WINDOW_MS } from '../src/lib/social/flags.ts'

const dbPath = `/tmp/social-quote-edits-${process.pid}.sqlite`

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

test('quote and edit pages stay gated, with no-JS forms and a 15-minute window', () => {
  const quote = readFileSync(new URL('../src/app/social/quote/[id]/page.tsx', import.meta.url), 'utf8')
  const edit = readFileSync(new URL('../src/app/social/p/[id]/edit/page.tsx', import.meta.url), 'utf8')
  const card = readFileSync(new URL('../src/components/social/post-card.tsx', import.meta.url), 'utf8')
  const composer = readFileSync(new URL('../src/components/social/composer.tsx', import.meta.url), 'utf8')
  const edits = readFileSync(new URL('../src/lib/social/edits.ts', import.meta.url), 'utf8')
  assert.match(quote, /requireSocialUser/)
  assert.match(edit, /requireSocialUser/)
  assert.match(composer, /method="post"/)
  assert.match(composer, /quoteId/)
  assert.match(card, /Quote/)
  assert.match(card, /Edited/)
  assert.equal(card.includes('/history'), false)
  assert.equal(card.includes('History'), false)
  assert.equal(edits.includes('social_post_edits'), false)
  assert.throws(() => readFileSync(new URL('../src/app/social/p/[id]/history/page.tsx', import.meta.url)))
  const now = Date.parse('2026-12-30T02:00:00.000Z')
  assert.equal(withinEditWindow('2026-12-30T01:46:00.000Z', now), true)
  assert.equal(withinEditWindow('2026-12-30T01:44:00.000Z', now), false)
  assert.equal(EDIT_WINDOW_MS, 15 * 60 * 1000)
})

test('quotes embed the original post, edits keep the marker, and history is gone', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousAdmins = process.env.SOCIAL_ADMINS
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  process.env.SOCIAL_ADMINS = 'quoteadmin'
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    const service = await import('../src/lib/social/service.ts')
    await db.socialStore()
    const alice = await register(route, 'quotealice')
    const bob = await register(route, 'quotebob')
    const admin = await register(route, 'quoteadmin')

    const signedOutHistory = await route.GET(browserRequest('posts/pst_missing/history'), {
      params: Promise.resolve({ path: ['posts', 'pst_missing', 'history'] })
    })
    assert.equal(signedOutHistory.status, 404)

    const posted = await route.POST(
      browserRequest('posts', { method: 'POST', token: alice, body: JSON.stringify({ body: 'original grove note' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(posted.status, 200)
    const postId = String((await jsonOf(posted)).id)

    const quoted = await route.POST(
      browserRequest('posts', {
        method: 'POST',
        token: bob,
        body: JSON.stringify({ body: 'quoting alice', quoteId: postId })
      }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(quoted.status, 200)
    const quoteId = String((await jsonOf(quoted)).id)
    const quoteRow = await service.getPost(quoteId)
    assert.equal(quoteRow?.quote_id, postId)
    const bobUser = await db.sqlGet<{ id: string; username: string; pgp_public_key: string; pgp_fingerprint: string; bio: string; is_banned: number; ban_reason: string | null; created_at: string }>(
      `select id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, ban_reason, created_at from social_users where username = 'quotebob'`
    )
    assert.ok(bobUser)
    const [decorated] = await service.decoratePosts(quoteRow ? [quoteRow] : [], bobUser)
    assert.equal(decorated?.quote?.username, 'quotealice')
    assert.equal(decorated?.quote?.body, 'original grove note')
    assert.equal(decorated?.quote?.unavailable, false)

    const strangerEdit = await route.POST(
      browserRequest(`posts/${postId}/edit`, { method: 'POST', token: bob, body: JSON.stringify({ body: 'hijack' }) }),
      { params: Promise.resolve({ path: ['posts', postId, 'edit'] }) }
    )
    assert.equal(strangerEdit.status, 403)

    const edited = await route.POST(
      browserRequest(`posts/${postId}/edit`, { method: 'POST', token: alice, body: JSON.stringify({ body: 'edited grove note' }) }),
      { params: Promise.resolve({ path: ['posts', postId, 'edit'] }) }
    )
    assert.equal(edited.status, 200)
    const after = await service.getPost(postId)
    assert.equal(after?.body, 'edited grove note')
    assert.ok(after?.edited_at)

    const history = await route.GET(browserRequest(`posts/${postId}/history`, { token: bob }), {
      params: Promise.resolve({ path: ['posts', postId, 'history'] })
    })
    assert.equal(history.status, 404)
    const editTable = await db.sqlGet<{ name: string }>(
      `select name from sqlite_master where type = 'table' and name = 'social_post_edits'`
    )
    assert.equal(editTable, undefined)

    await db.sqlRun(
      `create table social_post_edits (
          id text primary key,
          post_id text not null,
          user_id text not null,
          body text not null,
          signed_body text,
          signature_verified integer not null default 0,
          created_at text not null
        )`
    )
    await db.sqlRun(
      `insert into social_post_edits (id, post_id, user_id, body, signed_body, signature_verified, created_at)
       values ('edt_old', ?, 'usr_old', 'original grove note', null, 0, ?)`,
      [postId, '2026-12-30T02:00:00.000Z']
    )
    ;(globalThis as { socialSchema?: Promise<void> }).socialSchema = undefined
    await db.socialStore()
    const dropped = await db.sqlGet<{ name: string }>(
      `select name from sqlite_master where type = 'table' and name = 'social_post_edits'`
    )
    assert.equal(dropped, undefined)

    await db.sqlRun(`update social_posts set created_at = ? where id = ?`, ['2020-01-01T00:00:00.000Z', postId])
    const late = await route.POST(
      browserRequest(`posts/${postId}/edit`, { method: 'POST', token: alice, body: JSON.stringify({ body: 'too late' }) }),
      { params: Promise.resolve({ path: ['posts', postId, 'edit'] }) }
    )
    assert.equal(late.status, 403)

    await route.POST(
      browserRequest(`posts/${postId}/delete`, { method: 'POST', token: alice, body: JSON.stringify({}) }),
      { params: Promise.resolve({ path: ['posts', postId, 'delete'] }) }
    )
    const afterDelete = await service.getPost(quoteId)
    const [quotedAfter] = await service.decoratePosts(afterDelete ? [afterDelete] : [], bobUser)
    assert.equal(quotedAfter?.quote?.unavailable, true)

    const bobPost = await route.POST(
      browserRequest('posts', { method: 'POST', token: bob, body: JSON.stringify({ body: 'bob original' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    const bobPostId = String((await jsonOf(bobPost)).id)
    await route.POST(
      browserRequest(`posts/${bobPostId}/edit`, { method: 'POST', token: bob, body: JSON.stringify({ body: 'bob edited' }) }),
      { params: Promise.resolve({ path: ['posts', bobPostId, 'edit'] }) }
    )
    const aliceQuote = await route.POST(
      browserRequest('posts', {
        method: 'POST',
        token: alice,
        body: JSON.stringify({ body: 'alice quoting bob', quoteId: bobPostId })
      }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(aliceQuote.status, 200)
    const aliceQuoteId = String((await jsonOf(aliceQuote)).id)
    const carol = await register(route, 'quotecarol')
    const carolQuote = await route.POST(
      browserRequest('posts', {
        method: 'POST',
        token: carol,
        body: JSON.stringify({ body: 'carol quoting bob quote', quoteId })
      }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(carolQuote.status, 200)
    const carolQuoteId = String((await jsonOf(carolQuote)).id)
    const like = await route.POST(
      browserRequest(`posts/${quoteId}/like`, { method: 'POST', token: carol, body: JSON.stringify({}) }),
      { params: Promise.resolve({ path: ['posts', quoteId, 'like'] }) }
    )
    assert.equal(like.status, 200)
    const ban = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: admin, body: JSON.stringify({ username: 'quotebob', reason: 'spam' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(ban.status, 200)
    const leftoverQuotes = await db.sqlGet<{ n: number }>(
      `select count(*) as n from social_posts where user_id = ? and quote_id is not null`,
      [bobUser.id]
    )
    assert.equal(Number(leftoverQuotes?.n ?? 0), 0)
    assert.equal(await service.getPost(quoteId), null)
    const leftoverLikes = await db.sqlGet<{ n: number }>(`select count(*) as n from social_likes where post_id = ?`, [quoteId])
    assert.equal(Number(leftoverLikes?.n ?? 0), 0)
    const aliceQuoteRow = await service.getPost(aliceQuoteId)
    const carolQuoteRow = await service.getPost(carolQuoteId)
    assert.equal(aliceQuoteRow?.quote_id, bobPostId)
    assert.equal(carolQuoteRow?.quote_id, quoteId)
    const [aliceQuoted] = await service.decoratePosts(aliceQuoteRow ? [aliceQuoteRow] : [], bobUser)
    const [carolQuoted] = await service.decoratePosts(carolQuoteRow ? [carolQuoteRow] : [], bobUser)
    assert.equal(aliceQuoted?.quote?.unavailable, true)
    assert.equal(carolQuoted?.quote?.unavailable, true)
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
