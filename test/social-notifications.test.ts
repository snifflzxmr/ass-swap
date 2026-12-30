import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'
import { extractMentions } from '../src/lib/social/mentions.ts'
import { renderPostHtml } from '../src/lib/social/text.ts'

const dbPath = `/tmp/social-notifications-${process.pid}.sqlite`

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

test('mentions parse as handles and render as profile links', () => {
  assert.deepEqual(extractMentions('hi @Alice and @bob_1, not @ab or email@x.com'), ['alice', 'bob_1'])
  const html = renderPostHtml('hello @Alice see https://example.com/@bob')
  assert.match(html, /<a href="\/social\/u\/alice">@Alice<\/a>/)
  assert.match(html, /href="https:\/\/example.com\/@bob"/)
  assert.equal(html.includes('<a href="/social/u/bob">'), false)
  assert.equal(renderPostHtml('<b>@alice</b>').includes('<b>'), false)
  const custom = renderPostHtml('ping @carol', { mentionHrefs: { carol: '/u/carol' } })
  assert.match(custom, /href="\/u\/carol"/)
})

test('notification pages and APIs stay gated, with no-JS mark-read forms', () => {
  const page = readFileSync(new URL('../src/app/social/notifications/page.tsx', import.meta.url), 'utf8')
  const shell = readFileSync(new URL('../src/components/social/shell.tsx', import.meta.url), 'utf8')
  const badge = readFileSync(new URL('../src/components/social/notify-badge.tsx', import.meta.url), 'utf8')
  assert.match(page, /requireSocialUser\('\/social\/notifications'\)/)
  assert.match(page, /method="post"/)
  assert.match(page, /Mark all read/)
  assert.match(shell, /Notifications/)
  assert.match(shell, /SocialNotifyBadge/)
  assert.match(badge, /10_000/)
  assert.match(badge, /\/api\/social\/live/)
  assert.equal(page.includes('mailto:'), false)
})

test('likes, follows, replies, and mentions create in-app notices that prune and purge', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousAdmins = process.env.SOCIAL_ADMINS
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  process.env.SOCIAL_ADMINS = 'noteadmin'
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    await db.socialStore()
    const alice = await register(route, 'notealice')
    const bob = await register(route, 'notebob')
    const carol = await register(route, 'notecarol')
    const admin = await register(route, 'noteadmin')

    const signedOut = await route.GET(browserRequest('notifications'), { params: Promise.resolve({ path: ['notifications'] }) })
    assert.equal(signedOut.status, 401)
    const signedOutLive = await route.GET(browserRequest('live'), { params: Promise.resolve({ path: ['live'] }) })
    assert.equal(signedOutLive.status, 401)

    const posted = await route.POST(
      browserRequest('posts', { method: 'POST', token: alice, body: JSON.stringify({ body: 'hello @notebob and @notealice' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    const postId = String((await jsonOf(posted)).id)

    const like = await route.POST(browserRequest(`posts/${postId}/like`, { method: 'POST', token: bob, body: JSON.stringify({}) }), {
      params: Promise.resolve({ path: ['posts', postId, 'like'] })
    })
    assert.equal(like.status, 200)

    const selfLike = await route.POST(browserRequest(`posts/${postId}/like`, { method: 'POST', token: alice, body: JSON.stringify({}) }), {
      params: Promise.resolve({ path: ['posts', postId, 'like'] })
    })
    assert.equal(selfLike.status, 200)

    const follow = await route.POST(
      browserRequest('follow', { method: 'POST', token: bob, body: JSON.stringify({ username: 'notealice' }) }),
      { params: Promise.resolve({ path: ['follow'] }) }
    )
    assert.equal(follow.status, 200)

    const reply = await route.POST(
      browserRequest('posts', {
        method: 'POST',
        token: carol,
        body: JSON.stringify({ body: 'nice post @notealice', parentId: postId })
      }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(reply.status, 200)

    const aliceNotes = await jsonOf(
      await route.GET(browserRequest('notifications', { token: alice }), { params: Promise.resolve({ path: ['notifications'] }) })
    )
    const aliceItems = aliceNotes.items as Array<{ kind: string; actor_username: string; read_at: string | null }>
    const kinds = aliceItems.map(item => item.kind).sort()
    assert.deepEqual(kinds, ['follow', 'like', 'reply'])
    assert.equal(aliceItems.some(item => item.kind === 'mention' && item.actor_username === 'notealice'), false)
    assert.equal(Number(aliceNotes.unread) >= 3, true)

    const bobNotes = await jsonOf(
      await route.GET(browserRequest('notifications', { token: bob }), { params: Promise.resolve({ path: ['notifications'] }) })
    )
    const bobItems = bobNotes.items as Array<{ kind: string }>
    assert.equal(bobItems.some(item => item.kind === 'mention'), true)

    const live = await jsonOf(await route.GET(browserRequest('live', { token: alice }), { params: Promise.resolve({ path: ['live'] }) }))
    assert.equal(Number(live.unreadNotifications) >= 3, true)

    const firstId = String((aliceItems[0] as { id?: string } | undefined)?.id ?? '')
    const listed = aliceNotes.items as Array<{ id: string }>
    const markOne = await route.POST(
      browserRequest('notifications/read', { method: 'POST', token: alice, body: JSON.stringify({ id: listed[0]?.id }) }),
      { params: Promise.resolve({ path: ['notifications', 'read'] }) }
    )
    assert.equal(markOne.status, 200)
    void firstId

    const markAll = await route.POST(
      browserRequest('notifications/read', { method: 'POST', token: alice, body: JSON.stringify({}) }),
      { params: Promise.resolve({ path: ['notifications', 'read'] }) }
    )
    assert.equal(markAll.status, 200)
    const unread = await jsonOf(
      await route.GET(browserRequest('notifications/unread', { token: alice }), {
        params: Promise.resolve({ path: ['notifications', 'unread'] })
      })
    )
    assert.equal(unread.unread, 0)

    const old = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000).toISOString()
    await db.sqlRun(
      `insert into social_notifications (id, user_id, actor_id, kind, post_id, created_at, read_at)
       values ('ntf_oldnotice000001', (select id from social_users where username = 'notealice'),
               (select id from social_users where username = 'notebob'), 'like', ?, ?, null)`,
      [postId, old]
    )
    const afterPrune = await jsonOf(
      await route.GET(browserRequest('notifications', { token: alice }), { params: Promise.resolve({ path: ['notifications'] }) })
    )
    const remaining = afterPrune.items as Array<{ id: string }>
    assert.equal(remaining.some(item => item.id === 'ntf_oldnotice000001'), false)

    const ban = await route.POST(
      browserRequest('admin/ban', { method: 'POST', token: admin, body: JSON.stringify({ username: 'notebob', reason: 'spam' }) }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(ban.status, 200)
    const leftover = await db.sqlAll<{ n: number }>(
      `select count(*) as n from social_notifications
        where actor_id = (select id from social_users where username = 'notebob')
           or user_id = (select id from social_users where username = 'notebob')`
    )
    assert.equal(Number(leftover[0]?.n ?? 0), 0)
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
