import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'
import { extractHashtags, normalizeTag } from '../src/lib/social/hashtags.ts'
import { renderPostHtml } from '../src/lib/social/text.ts'

const dbPath = `/tmp/social-search-${process.pid}.sqlite`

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

test('hashtags parse and render as tag links', () => {
  assert.equal(normalizeTag('#Leaf_42'), 'leaf_42')
  assert.deepEqual(extractHashtags('gm #Monero and #leaf see https://example.com/#frag'), ['monero', 'leaf'])
  const html = renderPostHtml('gm #Leaf and https://example.com/#xmr')
  assert.match(html, /<a href="\/social\/tag\/leaf">#Leaf<\/a>/)
  assert.match(html, /href="https:\/\/example.com\/#xmr"/)
  assert.equal(html.includes('/social/tag/xmr'), false)
  const custom = renderPostHtml('sesh #grove', { tagHrefs: { grove: '/tag/grove' } })
  assert.match(custom, /href="\/tag\/grove"/)
})

test('search pages stay gated, queries are not stored, and trending is a sidebar plus mobile section', () => {
  const page = readFileSync(new URL('../src/app/social/search/page.tsx', import.meta.url), 'utf8')
  const tag = readFileSync(new URL('../src/app/social/tag/[tag]/page.tsx', import.meta.url), 'utf8')
  const shell = readFileSync(new URL('../src/components/social/shell.tsx', import.meta.url), 'utf8')
  const schema = readFileSync(new URL('../src/lib/social/db.ts', import.meta.url), 'utf8')
  const search = readFileSync(new URL('../src/lib/social/search.ts', import.meta.url), 'utf8')
  assert.match(page, /requireSocialUser\('\/social\/search'\)/)
  assert.match(page, /method="get"/)
  assert.match(page, /Search queries are not stored/)
  assert.match(tag, /requireSocialUser/)
  assert.match(shell, /SocialTrending/)
  assert.match(shell, /social-trending-mobile|SocialTrending mobile/)
  assert.equal(/social_search|search_quer/i.test(schema), false)
  assert.equal(/insert into .*search/i.test(search), false)
})

test('search finds posts, people, and tags, trending counts recent tags, and ban purges tag rows', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousAdmins = process.env.SOCIAL_ADMINS
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  process.env.SOCIAL_ADMINS = 'tagadmin'
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    await db.socialStore()
    const alice = await register(route, 'tagalice')
    const bob = await register(route, 'tagbob')
    const admin = await register(route, 'tagadmin')

    const signedOut = await route.GET(browserRequest('search?q=leaf'), { params: Promise.resolve({ path: ['search'] }) })
    assert.equal(signedOut.status, 401)
    const signedOutTag = await route.GET(browserRequest('tag/leaf'), { params: Promise.resolve({ path: ['tag', 'leaf'] }) })
    assert.equal(signedOutTag.status, 401)
    const signedOutTrend = await route.GET(browserRequest('trending'), { params: Promise.resolve({ path: ['trending'] }) })
    assert.equal(signedOutTrend.status, 401)

    const posted = await route.POST(
      browserRequest('posts', { method: 'POST', token: alice, body: JSON.stringify({ body: 'fresh #leaf and #grove notes' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(posted.status, 200)
    await route.POST(
      browserRequest('posts', { method: 'POST', token: bob, body: JSON.stringify({ body: 'another #leaf post' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )

    const found = await jsonOf(
      await route.GET(browserRequest('search?q=leaf', { token: alice }), { params: Promise.resolve({ path: ['search'] }) })
    )
    const posts = found.posts as Array<{ body: string }>
    const tags = found.tags as Array<{ tag: string; posts: number }>
    assert.equal(posts.some(post => post.body.includes('#leaf')), true)
    assert.equal(tags.some(row => row.tag === 'leaf' && row.posts >= 2), true)

    const people = await jsonOf(
      await route.POST(browserRequest('search', { method: 'POST', token: alice, body: JSON.stringify({ q: 'tagbob' }) }), {
        params: Promise.resolve({ path: ['search'] })
      })
    )
    const matches = people.people as Array<{ username: string }>
    assert.equal(matches.some(person => person.username === 'tagbob'), true)

    const tagFeed = await jsonOf(
      await route.GET(browserRequest('tag/leaf', { token: alice }), { params: Promise.resolve({ path: ['tag', 'leaf'] }) })
    )
    assert.equal((tagFeed.posts as unknown[]).length >= 2, true)

    const trending = await jsonOf(
      await route.GET(browserRequest('trending', { token: alice }), { params: Promise.resolve({ path: ['trending'] }) })
    )
    const trend = trending.tags as Array<{ tag: string; posts: number }>
    assert.equal(trend.some(row => row.tag === 'leaf' && row.posts >= 2), true)

    const tables = await db.sqlAll<{ name: string }>(`select name from sqlite_master where type = 'table'`)
    assert.equal(tables.some(row => /search/i.test(row.name)), false)

    const ban = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: admin, body: JSON.stringify({ username: 'tagbob', reason: 'spam' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(ban.status, 200)
    const leftover = await db.sqlGet<{ n: number }>(
      `select count(*) as n from social_post_tags where post_id in (select id from social_posts where user_id = (select id from social_users where username = 'tagbob'))`
    )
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
