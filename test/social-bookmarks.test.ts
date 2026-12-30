import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'

const dbPath = `/tmp/social-bookmarks-${process.pid}.sqlite`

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

test('bookmark and list pages stay gated and keep no-JS forms', () => {
  const bookmarks = readFileSync(new URL('../src/app/social/bookmarks/page.tsx', import.meta.url), 'utf8')
  const lists = readFileSync(new URL('../src/app/social/lists/page.tsx', import.meta.url), 'utf8')
  const feed = readFileSync(new URL('../src/app/social/lists/[id]/page.tsx', import.meta.url), 'utf8')
  const card = readFileSync(new URL('../src/components/social/post-card.tsx', import.meta.url), 'utf8')
  assert.match(bookmarks, /requireSocialUser\('\/social\/bookmarks'\)/)
  assert.match(lists, /method="post"/)
  assert.match(feed, /notFound\(\)/)
  assert.match(feed, /\/rename/)
  assert.match(feed, /Rename list/)
  assert.match(feed, /method="post"/)
  assert.match(card, /\/bookmark/)
  assert.match(card, /Bookmark/)
})

test('bookmarks stay private, lists have their own feed, and ban purges both', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousAdmins = process.env.SOCIAL_ADMINS
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  process.env.SOCIAL_ADMINS = 'listadmin'
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    await db.socialStore()
    const alice = await register(route, 'listalice')
    const bob = await register(route, 'listbob')
    const admin = await register(route, 'listadmin')

    const signedOutBookmarks = await route.GET(browserRequest('bookmarks'), { params: Promise.resolve({ path: ['bookmarks'] }) })
    assert.equal(signedOutBookmarks.status, 401)
    const signedOutLists = await route.GET(browserRequest('lists'), { params: Promise.resolve({ path: ['lists'] }) })
    assert.equal(signedOutLists.status, 401)

    const posted = await route.POST(
      browserRequest('posts', { method: 'POST', token: bob, body: JSON.stringify({ body: 'save this post' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    const postId = String((await jsonOf(posted)).id)

    const bookmark = await route.POST(
      browserRequest(`posts/${postId}/bookmark`, { method: 'POST', token: alice, body: JSON.stringify({}) }),
      { params: Promise.resolve({ path: ['posts', postId, 'bookmark'] }) }
    )
    assert.equal(bookmark.status, 200)
    assert.equal((await jsonOf(bookmark)).bookmarked, true)

    const aliceSaved = await jsonOf(
      await route.GET(browserRequest('bookmarks', { token: alice }), { params: Promise.resolve({ path: ['bookmarks'] }) })
    )
    assert.equal((aliceSaved.posts as Array<{ id: string }>).some(post => post.id === postId), true)

    const bobSaved = await jsonOf(
      await route.GET(browserRequest('bookmarks', { token: bob }), { params: Promise.resolve({ path: ['bookmarks'] }) })
    )
    assert.equal((bobSaved.posts as unknown[]).length, 0)

    const created = await route.POST(
      browserRequest('lists', { method: 'POST', token: alice, body: JSON.stringify({ name: 'Night growers' }) }),
      { params: Promise.resolve({ path: ['lists'] }) }
    )
    assert.equal(created.status, 200)
    const listId = String((await jsonOf(created)).id)

    const bobPeek = await route.GET(browserRequest(`lists/${listId}`, { token: bob }), {
      params: Promise.resolve({ path: ['lists', listId] })
    })
    assert.equal(bobPeek.status, 404)
    assert.equal((await jsonOf(bobPeek)).error, 'List not found.')

    const missing = await route.GET(browserRequest('lists/lst_missinglist0001', { token: alice }), {
      params: Promise.resolve({ path: ['lists', 'lst_missinglist0001'] })
    })
    assert.equal(missing.status, 404)
    const invalid = await route.GET(browserRequest('lists/not-a-list', { token: alice }), {
      params: Promise.resolve({ path: ['lists', 'not-a-list'] })
    })
    assert.equal(invalid.status, 404)

    const renamed = await route.POST(
      browserRequest(`lists/${listId}/rename`, { method: 'POST', token: alice, body: JSON.stringify({ name: '  Grove circle  ' }) }),
      { params: Promise.resolve({ path: ['lists', listId, 'rename'] }) }
    )
    assert.equal(renamed.status, 200)
    assert.equal((await jsonOf(renamed)).name, 'Grove circle')

    const tooLong = await route.POST(
      browserRequest(`lists/${listId}/rename`, {
        method: 'POST',
        token: alice,
        body: JSON.stringify({ name: 'x'.repeat(41) })
      }),
      { params: Promise.resolve({ path: ['lists', listId, 'rename'] }) }
    )
    assert.equal(tooLong.status, 400)

    const emptyRename = await route.POST(
      browserRequest(`lists/${listId}/rename`, { method: 'POST', token: alice, body: JSON.stringify({ name: '   ' }) }),
      { params: Promise.resolve({ path: ['lists', listId, 'rename'] }) }
    )
    assert.equal(emptyRename.status, 400)

    const bobRename = await route.POST(
      browserRequest(`lists/${listId}/rename`, { method: 'POST', token: bob, body: JSON.stringify({ name: 'Stolen' }) }),
      { params: Promise.resolve({ path: ['lists', listId, 'rename'] }) }
    )
    assert.equal(bobRename.status, 404)
    assert.equal((await jsonOf(bobRename)).error, 'List not found.')

    const markup = await route.POST(
      browserRequest(`lists/${listId}/rename`, {
        method: 'POST',
        token: alice,
        body: JSON.stringify({ name: '<b>Grove</b>' })
      }),
      { params: Promise.resolve({ path: ['lists', listId, 'rename'] }) }
    )
    assert.equal(markup.status, 200)
    assert.equal((await jsonOf(markup)).name, '<b>Grove</b>')

    const added = await route.POST(
      browserRequest(`lists/${listId}/add`, { method: 'POST', token: alice, body: JSON.stringify({ username: 'listbob' }) }),
      { params: Promise.resolve({ path: ['lists', listId, 'add'] }) }
    )
    assert.equal(added.status, 200)

    const feed = await jsonOf(
      await route.GET(browserRequest(`lists/${listId}`, { token: alice }), { params: Promise.resolve({ path: ['lists', listId] }) })
    )
    assert.equal((feed.posts as Array<{ id: string }>).some(post => post.id === postId), true)
    assert.equal((feed.members as Array<{ username: string }>).some(member => member.username === 'listbob'), true)

    const ban = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: admin, body: JSON.stringify({ username: 'listalice', reason: 'spam' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(ban.status, 200)
    const leftoverBookmarks = await db.sqlGet<{ n: number }>(
      `select count(*) as n from social_bookmarks where user_id = (select id from social_users where username = 'listalice')`
    )
    const leftoverLists = await db.sqlGet<{ n: number }>(
      `select count(*) as n from social_lists where user_id = (select id from social_users where username = 'listalice')`
    )
    assert.equal(Number(leftoverBookmarks?.n ?? 0), 0)
    assert.equal(Number(leftoverLists?.n ?? 0), 0)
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
