import assert from 'node:assert/strict'
import test from 'node:test'
import { unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'

const dbPath = `/tmp/social-pgp-${process.pid}.sqlite`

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
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /Path=\//)
  assert.equal(/Domain=/i.test(cookie), false)
  return match[1]
}

async function jsonOf(response: Response) {
  return (await response.json()) as Record<string, unknown>
}

async function makeKey(name: string) {
  const { privateKey, publicKey } = await openpgp.generateKey({
    type: 'ecc',
    curve: 'curve25519',
    userIDs: [{ name, email: `${name}@example.test` }],
    format: 'armored'
  })
  return {
    publicKey,
    privateKey,
    privateKeyObj: await openpgp.readPrivateKey({ armoredKey: privateKey })
  }
}

async function decryptCode(privateKey: openpgp.PrivateKey, armored: string): Promise<string> {
  const decrypted = await openpgp.decrypt({
    message: await openpgp.readMessage({ armoredMessage: armored }),
    decryptionKeys: privateKey
  })
  const text = String(decrypted.data)
  const match = text.match(/Code:\s*(\S+)/)
  assert.ok(match?.[1], 'challenge code missing')
  return match[1]
}

test('social pgp register, login, wrong code, expiry, and reuse', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    await db.socialStore()
    const seeded = await db.sqlAll<{ n: number }>('select count(*) as n from social_users')
    assert.equal(Number(seeded[0]?.n ?? 0), 0)
    const route = await import('../src/app/api/social/[...path]/route.ts')
    await db.socialStore()

    const alice = await makeKey('alice')
    const bob = await makeKey('bob')

    const start = await route.POST(
      browserRequest('auth/register/start', {
        method: 'POST',
        body: JSON.stringify({ username: 'alice', pgpPublicKey: alice.publicKey })
      }),
      { params: Promise.resolve({ path: ['auth', 'register', 'start'] }) }
    )
    assert.equal(start.status, 200)
    const issued = await jsonOf(start)
    assert.equal(typeof issued.challengeId, 'string')
    assert.match(String(issued.encryptedChallenge), /BEGIN PGP MESSAGE/)

    const wrong = await route.POST(
      browserRequest('auth/register/finish', {
        method: 'POST',
        body: JSON.stringify({ challengeId: issued.challengeId, proof: 'not-the-code' })
      }),
      { params: Promise.resolve({ path: ['auth', 'register', 'finish'] }) }
    )
    assert.equal(wrong.status, 400)
    assert.match(String((await jsonOf(wrong)).error), /wrong/)

    const code = await decryptCode(alice.privateKeyObj, String(issued.encryptedChallenge))
    const finish = await route.POST(
      browserRequest('auth/register/finish', {
        method: 'POST',
        body: JSON.stringify({ challengeId: issued.challengeId, proof: code })
      }),
      { params: Promise.resolve({ path: ['auth', 'register', 'finish'] }) }
    )
    assert.equal(finish.status, 200)
    const aliceToken = cookieToken(finish)
    const aliceUser = (await jsonOf(finish)).user as { username: string }
    assert.equal(aliceUser.username, 'alice')

    const reuse = await route.POST(
      browserRequest('auth/register/finish', {
        method: 'POST',
        body: JSON.stringify({ challengeId: issued.challengeId, proof: code })
      }),
      { params: Promise.resolve({ path: ['auth', 'register', 'finish'] }) }
    )
    assert.equal(reuse.status, 400)
    assert.match(String((await jsonOf(reuse)).error), /already used/)

    const loginStart = await route.POST(
      browserRequest('auth/login/start', {
        method: 'POST',
        body: JSON.stringify({ identity: 'alice' })
      }),
      { params: Promise.resolve({ path: ['auth', 'login', 'start'] }) }
    )
    assert.equal(loginStart.status, 200)
    const loginIssued = await jsonOf(loginStart)
    const loginCode = await decryptCode(alice.privateKeyObj, String(loginIssued.encryptedChallenge))
    const loginFinish = await route.POST(
      browserRequest('auth/login/finish', {
        method: 'POST',
        body: JSON.stringify({ challengeId: loginIssued.challengeId, proof: loginCode })
      }),
      { params: Promise.resolve({ path: ['auth', 'login', 'finish'] }) }
    )
    assert.equal(loginFinish.status, 200)
    cookieToken(loginFinish)

    const bobStart = await route.POST(
      browserRequest('auth/register/start', {
        method: 'POST',
        body: JSON.stringify({ username: 'bob', pgpPublicKey: bob.publicKey })
      }),
      { params: Promise.resolve({ path: ['auth', 'register', 'start'] }) }
    )
    const bobIssued = await jsonOf(bobStart)
    await db.sqlRun(`update social_pgp_challenges set expires_at = ? where id = ?`, ['2000-01-01T00:00:00.000Z', String(bobIssued.challengeId)])
    const bobCode = await decryptCode(bob.privateKeyObj, String(bobIssued.encryptedChallenge))
    const expired = await route.POST(
      browserRequest('auth/register/finish', {
        method: 'POST',
        body: JSON.stringify({ challengeId: bobIssued.challengeId, proof: bobCode })
      }),
      { params: Promise.resolve({ path: ['auth', 'register', 'finish'] }) }
    )
    assert.equal(expired.status, 400)
    assert.match(String((await jsonOf(expired)).error), /expired/)

    const me = await route.GET(browserRequest('me', { token: aliceToken }), { params: Promise.resolve({ path: ['me'] }) })
    const meJson = await jsonOf(me)
    assert.equal((meJson.user as { username: string }).username, 'alice')

    const users = await db.sqlAll<{ n: number }>('select count(*) as n from social_users')
    assert.equal(Number(users[0]?.n ?? 0), 1)
    const source = await import('node:fs').then(fs => fs.readFileSync(new URL('../src/lib/social/db.ts', import.meta.url), 'utf8'))
    assert.equal(/insert into social_users/i.test(source), false)
    assert.equal(/leafshot|demo_/i.test(source), false)
  } finally {
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
  }
})
