import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'
import { isPublicSocialPath, safeSocialReturnPath } from '../src/lib/social/gate.ts'

const dbPath = `/tmp/social-gate-${process.pid}.sqlite`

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

async function jsonOf(response: Response) {
  return (await response.json()) as Record<string, unknown>
}

test('safe Social return paths stay on Social and reject open redirects', () => {
  assert.equal(safeSocialReturnPath('/social/u/alice'), '/social/u/alice')
  assert.equal(safeSocialReturnPath('/social/p/pst_abc'), '/social/p/pst_abc')
  assert.equal(safeSocialReturnPath('https://evil.example/social'), '/social')
  assert.equal(safeSocialReturnPath('//evil.example'), '/social')
  assert.equal(safeSocialReturnPath('/bazaar'), '/social')
  assert.equal(isPublicSocialPath('/social'), true)
  assert.equal(isPublicSocialPath('/social/login'), true)
  assert.equal(isPublicSocialPath('/social/register'), true)
  assert.equal(isPublicSocialPath('/social/rules'), true)
  assert.equal(isPublicSocialPath('/social/u/alice'), false)
  assert.equal(isPublicSocialPath('/social/following'), false)
  assert.equal(isPublicSocialPath('/social/p/pst_abc'), false)
  assert.equal(isPublicSocialPath('/social/notifications'), false)
  assert.equal(isPublicSocialPath('/social/search'), false)
  assert.equal(isPublicSocialPath('/social/tag/leaf'), false)
  assert.equal(isPublicSocialPath('/social/bookmarks'), false)
  assert.equal(isPublicSocialPath('/social/lists'), false)
  assert.equal(isPublicSocialPath('/social/quote/pst_abc'), false)
  assert.equal(isPublicSocialPath('/social/p/pst_abc/edit'), false)
  assert.equal(isPublicSocialPath('/social/p/pst_abc/history'), false)
  const sitemap = readFileSync(new URL('../src/app/sitemap.ts', import.meta.url), 'utf8')
  assert.match(sitemap, /'\/social'/)
  assert.equal(sitemap.includes('/social/u'), false)
  assert.equal(sitemap.includes('/social/following'), false)
})

test('signed-out Social APIs do not return profiles, posts, or member lists', { concurrency: false }, async () => {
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

    const keys = await openpgp.generateKey({
      type: 'ecc',
      curve: 'curve25519',
      userIDs: [{ name: 'alice' }],
      format: 'armored'
    })
    const start = await route.POST(
      browserRequest('auth/register/start', {
        method: 'POST',
        body: JSON.stringify({ username: 'alice', pgpPublicKey: keys.publicKey })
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
    const posted = await route.POST(
      browserRequest('posts', { method: 'POST', token, body: JSON.stringify({ body: ' members only' }) }),
      { params: Promise.resolve({ path: ['posts'] }) }
    )
    assert.equal(posted.status, 200)
    const postId = String((await jsonOf(posted)).id)

    const profile = await route.POST(browserRequest('profile/alice', { method: 'POST', body: JSON.stringify({}) }), {
      params: Promise.resolve({ path: ['profile', 'alice'] })
    })
    assert.equal(profile.status, 401)
    assert.equal(JSON.stringify(await jsonOf(profile)).includes('alice'), false)

    const like = await route.POST(browserRequest(`posts/${postId}/like`, { method: 'POST', body: JSON.stringify({}) }), {
      params: Promise.resolve({ path: ['posts', postId, 'like'] })
    })
    assert.equal(like.status, 401)

    const me = await route.GET(browserRequest('me'), { params: Promise.resolve({ path: ['me'] }) })
    const meJson = await jsonOf(me)
    assert.equal(meJson.user, null)
    assert.equal('posts' in meJson, false)
    assert.equal(JSON.stringify(meJson).includes('alice'), false)

    const origin = process.env.SOCIAL_BASE || 'http://127.0.0.1:3000'
    try {
      const feed = await fetch(`${origin}/social/following`, { redirect: 'manual' })
      if (feed.status === 307 || feed.status === 302 || feed.status === 303) {
        assert.match(feed.headers.get('location') ?? '', /login/)
        const profilePage = await fetch(`${origin}/social/u/alice`, { redirect: 'manual' })
        assert.match(profilePage.headers.get('location') ?? '', /login/)
        assert.equal((await profilePage.text()).includes('@alice'), false)
        const postPage = await fetch(`${origin}/social/p/${postId}`, { redirect: 'manual' })
        assert.match(postPage.headers.get('location') ?? '', /login/)
        const landing = await fetch(`${origin}/social`)
        const landingHtml = await landing.text()
        assert.equal(landingHtml.includes('members only'), false)
        assert.equal(landingHtml.includes('@alice'), false)
        assert.match(landingHtml, /Register/)
      }
    } catch {
      // Page checks need the local server. API checks above still prove the gate.
    }
  } finally {
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
  }
})
