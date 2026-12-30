import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'
import { keccak256 } from 'ethers'
import sharp from 'sharp'
import { TEST_XMR_ADDRESS } from './bazaar-fixtures.ts'
import { encodeMoneroBase58 } from '../src/lib/monero-address.ts'
import { isPublicSocialPath } from '../src/lib/social/gate.ts'
import { setCreatorTestHooks, txHash } from '../src/lib/social/creator.ts'
import { globalTimeline, profilePosts, threadFor } from '../src/lib/social/service.ts'
import { liveSnapshot } from '../src/lib/social/live.ts'

const dbPath = `/tmp/social-paywall-${process.pid}.sqlite`

function resetDbFiles() {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      unlinkSync(`${dbPath}${suffix}`)
    } catch {
      // Fresh file.
    }
  }
}

function integratedAddress(): string {
  const body = new Uint8Array(73)
  body[0] = 0x13
  body[1] = 7
  const hash = keccak256(body).slice(2, 10)
  const bytes = new Uint8Array(77)
  bytes.set(body)
  for (let i = 0; i < 4; i++) bytes[73 + i] = Number.parseInt(hash.slice(i * 2, i * 2 + 2), 16)
  return encodeMoneroBase58(bytes)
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

async function userByName(username: string) {
  const db = await import('../src/lib/social/db.ts')
  const { SOCIAL_USER_COLUMNS } = await import('../src/lib/social/auth.ts')
  const row = await db.sqlGet(`select ${SOCIAL_USER_COLUMNS} from social_users where username = ?`, [username])
  assert.ok(row)
  return row as import('../src/lib/social/auth.ts').SocialUser
}

test('creator pages stay behind sign-in', () => {
  assert.equal(isPublicSocialPath('/social/creator'), false)
  assert.equal(isPublicSocialPath('/social/pay/pay_abc'), false)
  const tip = readFileSync(new URL('../src/components/social/tip-form.tsx', import.meta.url), 'utf8')
  const pay = readFileSync(new URL('../src/app/social/pay/[id]/page.tsx', import.meta.url), 'utf8')
  assert.match(tip, /name="customUsd"/)
  assert.match(tip, /name="usd"/)
  assert.match(pay, /name="next"/)
})

test('paywall access, secret hiding, and payment verification', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousBlob = process.env.BLOB_READ_WRITE_TOKEN
  const previousAdmins = process.env.SOCIAL_ADMINS
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  delete process.env.BLOB_READ_WRITE_TOKEN
  process.env.SOCIAL_ADMINS = 'payadmin'
  process.env.BAZAAR_DB_PATH = dbPath
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    await db.socialStore()
    const creatorTok = await register(route, 'paycreator')
    const fanTok = await register(route, 'payfan')
    const buyerTok = await register(route, 'paybuyer')
    const subTok = await register(route, 'paysub')
    const adminTok = await register(route, 'payadmin')
    const creator = await userByName('paycreator')
    const fan = await userByName('payfan')
    const buyer = await userByName('paybuyer')
    const sub = await userByName('paysub')

    const blocked = await route.POST(
      browserRequest('creator', {
        method: 'POST',
        token: creatorTok,
        body: JSON.stringify({
          address: integratedAddress(),
          subscriptionUsd: '9.00',
          affirm: '1',
          enable: '1'
        })
      }),
      { params: Promise.resolve({ path: ['creator'] }) }
    )
    assert.equal(blocked.status, 400)

    const saved = await route.POST(
      browserRequest('creator', {
        method: 'POST',
        token: creatorTok,
        body: JSON.stringify({
          address: TEST_XMR_ADDRESS,
          subscriptionUsd: '9.00',
          secretUsd: '15.00',
          secretTerm: 'days30',
          secretWithSub: '0',
          secretBlurb: 'Vault notes',
          affirm: '1',
          enable: '1'
        })
      }),
      { params: Promise.resolve({ path: ['creator'] }) }
    )
    assert.equal(saved.status, 200)

    const jpeg = await sharp({ create: { width: 80, height: 80, channels: 3, background: '#c9a227' } }).jpeg().toBuffer()
    async function post(token: string, fields: Record<string, string>) {
      const form = new FormData()
      for (const [key, value] of Object.entries(fields)) form.set(key, value)
      form.set('media', new File([jpeg], 'shot.jpg', { type: 'image/jpeg' }))
      return route.POST(browserRequest('posts', { method: 'POST', token, body: form }), {
        params: Promise.resolve({ path: ['posts'] })
      })
    }

    const subPost = await jsonOf(await post(creatorTok, { body: 'subscriber still', visibility: 'subscribers' }))
    const ppvPost = await jsonOf(await post(creatorTok, { body: 'ppv still', visibility: 'ppv', ppvUsd: '4.00' }))
    const secretPost = await jsonOf(await post(creatorTok, { body: 'secret still', visibility: 'secret' }))
    assert.ok(subPost.id && ppvPost.id && secretPost.id)

    const mediaId = async (postId: string) => {
      const row = await db.sqlGet<{ id: string }>('select id from social_media where post_id = ?', [postId])
      assert.ok(row?.id)
      return row.id
    }
    const subMedia = await mediaId(String(subPost.id))
    const ppvMedia = await mediaId(String(ppvPost.id))
    const secretMedia = await mediaId(String(secretPost.id))

    const signedOut = await route.GET(browserRequest(`media/${subMedia}`), {
      params: Promise.resolve({ path: ['media', subMedia] })
    })
    assert.equal(signedOut.status, 401)

    const fanLocked = await route.GET(browserRequest(`media/${subMedia}`, { token: fanTok }), {
      params: Promise.resolve({ path: ['media', subMedia] })
    })
    assert.equal(fanLocked.status, 403)
    const preview = await route.GET(browserRequest(`preview/${subMedia}`, { token: fanTok }), {
      params: Promise.resolve({ path: ['preview', subMedia] })
    })
    assert.equal(preview.status, 200)
    const previewBytes = Buffer.from(await preview.arrayBuffer())
    assert.notEqual(previewBytes.equals(jpeg), true)

    const secretGone = await route.GET(browserRequest(`media/${secretMedia}`, { token: fanTok }), {
      params: Promise.resolve({ path: ['media', secretMedia] })
    })
    assert.equal(secretGone.status, 404)
    const secretPreview = await route.GET(browserRequest(`preview/${secretMedia}`, { token: fanTok }), {
      params: Promise.resolve({ path: ['preview', secretMedia] })
    })
    assert.equal(secretPreview.status, 404)

    const feed = await globalTimeline(fan, 1)
    assert.equal(feed.posts.some(item => item.id === secretPost.id), false)
    const lockedCard = feed.posts.find(item => item.id === subPost.id)
    assert.equal(lockedCard?.locked, true)
    assert.equal(lockedCard?.body, '')
    assert.equal(lockedCard?.media[0]?.href.startsWith('/api/social/preview/'), true)
    assert.equal(await threadFor(String(secretPost.id), fan), null)
    const profile = await profilePosts('paycreator', fan, 1, 'all')
    assert.equal(profile?.posts.some(item => item.id === secretPost.id), false)

    const live = await liveSnapshot(fan, { posts: `${secretPost.id},${subPost.id}`, feed: 'global', since: '2000-01-01T00:00:00.000Z' })
    assert.equal(live.posts[String(secretPost.id)], undefined)
    assert.ok(live.posts[String(subPost.id)])

    const creatorMedia = await route.GET(browserRequest(`media/${secretMedia}`, { token: creatorTok }), {
      params: Promise.resolve({ path: ['media', secretMedia] })
    })
    assert.equal(creatorMedia.status, 200)
    const adminMedia = await route.GET(browserRequest(`media/${secretMedia}`, { token: adminTok }), {
      params: Promise.resolve({ path: ['media', secretMedia] })
    })
    assert.equal(adminMedia.status, 200)

    setCreatorTestHooks({ price: async () => 200 })
    const quote = await route.POST(
      browserRequest('subscribe', { method: 'POST', token: subTok, body: JSON.stringify({ username: 'paycreator' }) }),
      { params: Promise.resolve({ path: ['subscribe'] }) }
    )
    assert.equal(quote.status, 200)
    const orderId = String((await jsonOf(quote)).id)
    const order = await db.sqlGet<{ amount_xmr: string }>('select amount_xmr from social_creator_orders where id = ?', [orderId])
    assert.ok(order)

    const txid = 'ab'.repeat(32)
    const txKey = 'cd'.repeat(32)
    setCreatorTestHooks({
      price: async () => 200,
      verify: async () => ({
        paid: true,
        status: 'paid',
        reason: '',
        receivedXmr: Number(order.amount_xmr) * 0.97,
        confirmations: 2,
        txid,
        nodesAgreed: 1
      })
    })
    const under = await route.POST(
      browserRequest('pay/proof', {
        method: 'POST',
        token: subTok,
        body: JSON.stringify({ orderId, txid, txKey })
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(under.status, 400)

    setCreatorTestHooks({
      price: async () => 200,
      verify: async () => ({
        paid: false,
        status: 'unpaid',
        reason: 'bad proof',
        receivedXmr: 0,
        confirmations: 0,
        txid,
        nodesAgreed: 1
      })
    })
    const fake = await route.POST(
      browserRequest('pay/proof', {
        method: 'POST',
        token: subTok,
        body: JSON.stringify({ orderId, txid, txKey })
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(fake.status, 400)

    setCreatorTestHooks({
      price: async () => 200,
      verify: async () => ({
        paid: true,
        status: 'paid',
        reason: '',
        receivedXmr: Number(order.amount_xmr),
        confirmations: 1,
        txid,
        nodesAgreed: 1
      })
    })
    const paid = await route.POST(
      browserRequest('pay/proof', {
        method: 'POST',
        token: subTok,
        body: JSON.stringify({ orderId, txid, txKey })
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(paid.status, 200)
    const hashRow = await db.sqlGet<{ tx_hash: string }>('select tx_hash from social_creator_tx where tx_hash = ?', [txHash(txid)])
    assert.equal(hashRow?.tx_hash, txHash(txid))
    const reused = await route.POST(
      browserRequest('pay/proof', {
        method: 'POST',
        token: subTok,
        body: JSON.stringify({ orderId, txid, txKey })
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(reused.status, 200)

    const subMediaOk = await route.GET(browserRequest(`media/${subMedia}`, { token: subTok }), {
      params: Promise.resolve({ path: ['media', subMedia] })
    })
    assert.equal(subMediaOk.status, 200)

    await db.sqlRun(`update social_subscriptions set expires_at = '2000-01-01T00:00:00.000Z' where subscriber_id = ?`, [sub.id])
    const expired = await route.GET(browserRequest(`media/${subMedia}`, { token: subTok }), {
      params: Promise.resolve({ path: ['media', subMedia] })
    })
    assert.equal(expired.status, 403)

    const ppvQuote = await route.POST(
      browserRequest('unlock', { method: 'POST', token: buyerTok, body: JSON.stringify({ postId: ppvPost.id }) }),
      { params: Promise.resolve({ path: ['unlock'] }) }
    )
    const ppvOrder = String((await jsonOf(ppvQuote)).id)
    const ppvAmount = await db.sqlGet<{ amount_xmr: string }>('select amount_xmr from social_creator_orders where id = ?', [ppvOrder])
    const ppvTx = '11'.repeat(32)
    setCreatorTestHooks({
      price: async () => 200,
      verify: async () => ({
        paid: true,
        status: 'paid',
        reason: '',
        receivedXmr: Number(ppvAmount?.amount_xmr),
        confirmations: 1,
        txid: ppvTx,
        nodesAgreed: 1
      })
    })
    const unlocked = await route.POST(
      browserRequest('pay/proof', {
        method: 'POST',
        token: buyerTok,
        body: JSON.stringify({ orderId: ppvOrder, txid: ppvTx, txKey })
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(unlocked.status, 200)
    const buyerMedia = await route.GET(browserRequest(`media/${ppvMedia}`, { token: buyerTok }), {
      params: Promise.resolve({ path: ['media', ppvMedia] })
    })
    assert.equal(buyerMedia.status, 200)
    const fanPpv = await route.GET(browserRequest(`media/${ppvMedia}`, { token: fanTok }), {
      params: Promise.resolve({ path: ['media', ppvMedia] })
    })
    assert.equal(fanPpv.status, 403)

    const secretQuote = await route.POST(
      browserRequest('secret', { method: 'POST', token: buyerTok, body: JSON.stringify({ username: 'paycreator' }) }),
      { params: Promise.resolve({ path: ['secret'] }) }
    )
    const secretOrder = String((await jsonOf(secretQuote)).id)
    const secretAmount = await db.sqlGet<{ amount_xmr: string }>('select amount_xmr from social_creator_orders where id = ?', [secretOrder])
    const secretTx = '22'.repeat(32)
    setCreatorTestHooks({
      price: async () => 200,
      verify: async () => ({
        paid: true,
        status: 'paid',
        reason: '',
        receivedXmr: Number(secretAmount?.amount_xmr),
        confirmations: 1,
        txid: secretTx,
        nodesAgreed: 1
      })
    })
    const secretPaid = await route.POST(
      browserRequest('pay/proof', {
        method: 'POST',
        token: buyerTok,
        body: JSON.stringify({ orderId: secretOrder, txid: secretTx, txKey })
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(secretPaid.status, 200)
    const secretOpen = await route.GET(browserRequest(`media/${secretMedia}`, { token: buyerTok }), {
      params: Promise.resolve({ path: ['media', secretMedia] })
    })
    assert.equal(secretOpen.status, 200)
    assert.ok(await threadFor(String(secretPost.id), buyer))

    const replay = await route.POST(
      browserRequest('unlock', { method: 'POST', token: fanTok, body: JSON.stringify({ postId: ppvPost.id }) }),
      { params: Promise.resolve({ path: ['unlock'] }) }
    )
    const replayOrder = String((await jsonOf(replay)).id)
    const replayAmount = await db.sqlGet<{ amount_xmr: string }>('select amount_xmr from social_creator_orders where id = ?', [replayOrder])
    setCreatorTestHooks({
      price: async () => 200,
      verify: async () => ({
        paid: true,
        status: 'paid',
        reason: '',
        receivedXmr: Number(replayAmount?.amount_xmr),
        confirmations: 1,
        txid: ppvTx,
        nodesAgreed: 1
      })
    })
    const double = await route.POST(
      browserRequest('pay/proof', {
        method: 'POST',
        token: fanTok,
        body: JSON.stringify({ orderId: replayOrder, txid: ppvTx, txKey })
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(double.status, 409)

    const tipForm = await route.POST(
      browserRequest('tip', {
        method: 'POST',
        token: fanTok,
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: 'username=paycreator&usd=5&customUsd='
      }),
      { params: Promise.resolve({ path: ['tip'] }) }
    )
    assert.equal(tipForm.status, 200)
    const tipOrderId = String((await jsonOf(tipForm)).id)

    const failed = await route.POST(
      new Request('http://127.0.0.1/api/social/pay/proof', {
        method: 'POST',
        headers: {
          origin: 'http://127.0.0.1',
          host: '127.0.0.1',
          'sec-fetch-site': 'same-origin',
          cookie: `lb_social=${fanTok}`,
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'text/html'
        },
        body: `orderId=${tipOrderId}&txid=${'00'.repeat(32)}&txKey=${'11'.repeat(32)}`
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(failed.status, 303)
    assert.match(failed.headers.get('location') ?? '', new RegExp(`/social/pay/${tipOrderId}`))

    const liked = await route.POST(
      browserRequest(`posts/${subPost.id}/like`, { method: 'POST', token: fanTok, body: '{}' }),
      { params: Promise.resolve({ path: ['posts', String(subPost.id), 'like'] }) }
    )
    assert.equal(liked.status, 200)
    await db.sqlRun('update social_posts set hidden_review = 1 where id = ?', [subPost.id])
    const unliked = await route.POST(
      browserRequest(`posts/${subPost.id}/like`, { method: 'POST', token: fanTok, body: '{}' }),
      { params: Promise.resolve({ path: ['posts', String(subPost.id), 'like'] }) }
    )
    assert.equal(unliked.status, 200)
    assert.equal((await jsonOf(unliked)).liked, false)
    await db.sqlRun('update social_posts set hidden_review = 0 where id = ?', [subPost.id])

    const disabled = await route.POST(
      browserRequest('admin/creator', {
        method: 'POST',
        token: adminTok,
        body: JSON.stringify({ username: 'paycreator', enabled: '0' })
      }),
      { params: Promise.resolve({ path: ['admin', 'creator'] }) }
    )
    assert.equal(disabled.status, 200)
    const openBeforeDisable = await db.sqlGet<{ amount_xmr: string }>(
      'select amount_xmr from social_creator_orders where id = ?',
      [tipOrderId]
    )
    let matched = false
    setCreatorTestHooks({
      price: async () => 200,
      verify: async () => {
        matched = true
        return {
          paid: true,
          status: 'paid',
          reason: '',
          receivedXmr: Number(openBeforeDisable?.amount_xmr),
          confirmations: 1,
          txid: '33'.repeat(32),
          nodesAgreed: 1
        }
      }
    })
    const refused = await route.POST(
      browserRequest('pay/proof', {
        method: 'POST',
        token: fanTok,
        body: JSON.stringify({ orderId: tipOrderId, txid: '33'.repeat(32), txKey: 'cd'.repeat(32) })
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(refused.status, 400)
    assert.equal((await jsonOf(refused)).error, 'This creator is not selling access.')
    assert.equal(matched, false)
    const blockedSale = await route.POST(
      browserRequest('subscribe', { method: 'POST', token: fanTok, body: JSON.stringify({ username: 'paycreator' }) }),
      { params: Promise.resolve({ path: ['subscribe'] }) }
    )
    assert.equal(blockedSale.status, 400)
    const holderMedia = await route.GET(browserRequest(`media/${secretMedia}`, { token: buyerTok }), {
      params: Promise.resolve({ path: ['media', secretMedia] })
    })
    assert.equal(holderMedia.status, 200)
    const strangerMedia = await route.GET(browserRequest(`media/${subMedia}`, { token: fanTok }), {
      params: Promise.resolve({ path: ['media', subMedia] })
    })
    assert.equal(strangerMedia.status, 403)

    const ban = await route.POST(
      browserRequest('admin/ban', {
        method: 'POST',
        token: adminTok,
        body: JSON.stringify({ username: 'paycreator', reason: 'test' })
      }),
      { params: Promise.resolve({ path: ['admin', 'ban'] }) }
    )
    assert.equal(ban.status, 200)
    const leftover = await db.sqlGet<{ n: number }>('select count(*) as n from social_media where user_id = ?', [creator.id])
    assert.equal(Number(leftover?.n ?? 0), 0)
  } finally {
    setCreatorTestHooks({})
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
    if (previousBlob === undefined) delete process.env.BLOB_READ_WRITE_TOKEN
    else process.env.BLOB_READ_WRITE_TOKEN = previousBlob
    if (previousAdmins === undefined) delete process.env.SOCIAL_ADMINS
    else process.env.SOCIAL_ADMINS = previousAdmins
  }
})
