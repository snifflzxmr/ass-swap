import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, unlinkSync } from 'node:fs'
import * as openpgp from 'openpgp'
import { TEST_XMR_ADDRESS } from './bazaar-fixtures.ts'
import { setCreatorTestHooks } from '../src/lib/social/creator.ts'
import { isPublicSocialPath } from '../src/lib/social/gate.ts'

const dbPath = `/tmp/social-dm-${process.pid}.sqlite`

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
  return { token, publicKey: keys.publicKey, privateKey: keys.privateKey }
}

async function armor(text: string, keys: string[]) {
  return openpgp.encrypt({
    message: await openpgp.createMessage({ text }),
    encryptionKeys: await Promise.all(keys.map(armoredKey => openpgp.readKey({ armoredKey }))),
    format: 'armored'
  })
}

test('message pages stay behind sign-in and the client never posts a private key field', () => {
  assert.equal(isPublicSocialPath('/social/messages'), false)
  const app = readFileSync(new URL('../src/components/social/dm-app.tsx', import.meta.url), 'utf8')
  const route = readFileSync(new URL('../src/app/api/social/[...path]/route.ts', import.meta.url), 'utf8')
  assert.equal(app.includes('privateKey'), false)
  assert.match(app, /never sent to the/)
  assert.equal(route.includes('privateKey'), false)
  assert.match(route, /ciphertext/)
})

test('DMs reject plaintext, honor blocks, and keep paid wraps gated', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousBlob = process.env.BLOB_READ_WRITE_TOKEN
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  delete process.env.BLOB_READ_WRITE_TOKEN
  process.env.BAZAAR_DB_PATH = dbPath
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    await db.socialStore()
    const alice = await register(route, 'dmalice')
    const bob = await register(route, 'dmbob')
    const cara = await register(route, 'dmcara')

    const signedOut = await route.GET(browserRequest('messages'), { params: Promise.resolve({ path: ['messages'] }) })
    assert.equal(signedOut.status, 401)

    const plain = await route.POST(
      browserRequest('messages/send', {
        method: 'POST',
        token: alice.token,
        body: JSON.stringify({ username: 'dmbob', ciphertext: 'hello in the clear', body: 'hello in the clear' })
      }),
      { params: Promise.resolve({ path: ['messages', 'send'] }) }
    )
    assert.equal(plain.status, 400)
    const storedPlain = await db.sqlGet<{ n: number }>('select count(*) as n from social_dm_messages')
    assert.equal(Number(storedPlain?.n ?? 0), 0)

    const cipher = await armor('secret hello', [alice.publicKey, bob.publicKey])
    assert.match(cipher, /BEGIN PGP MESSAGE/)
    const sent = await route.POST(
      browserRequest('messages/send', {
        method: 'POST',
        token: alice.token,
        body: JSON.stringify({ username: 'dmbob', ciphertext: cipher })
      }),
      { params: Promise.resolve({ path: ['messages', 'send'] }) }
    )
    assert.equal(sent.status, 200)
    const sentBody = await jsonOf(sent)
    const convoId = String(sentBody.conversationId)
    const thread = await route.GET(browserRequest(`messages/c/${convoId}`, { token: bob.token }), {
      params: Promise.resolve({ path: ['messages', 'c', convoId] })
    })
    const threadBody = await jsonOf(thread)
    const messages = threadBody.messages as Array<{ ciphertext: string }>
    assert.equal(messages[0]?.ciphertext.includes('secret hello'), false)
    assert.match(messages[0]?.ciphertext ?? '', /BEGIN PGP MESSAGE/)

    const requests = await route.GET(browserRequest('messages?tab=requests', { token: bob.token }), {
      params: Promise.resolve({ path: ['messages'] })
    })
    const requestBody = await jsonOf(requests)
    assert.equal((requestBody.conversations as unknown[]).length, 1)

    const blocked = await route.POST(
      browserRequest('messages/block', { method: 'POST', token: bob.token, body: JSON.stringify({ username: 'dmalice' }) }),
      { params: Promise.resolve({ path: ['messages', 'block'] }) }
    )
    assert.equal(blocked.status, 200)
    const afterBlock = await route.POST(
      browserRequest('messages/send', {
        method: 'POST',
        token: alice.token,
        body: JSON.stringify({ username: 'dmbob', ciphertext: cipher })
      }),
      { params: Promise.resolve({ path: ['messages', 'send'] }) }
    )
    assert.equal(afterBlock.status, 403)

    const saved = await route.POST(
      browserRequest('creator', {
        method: 'POST',
        token: cara.token,
        body: JSON.stringify({
          address: TEST_XMR_ADDRESS,
          subscriptionUsd: '5.00',
          affirm: '1',
          enable: '1',
          dmInboxUsd: '3.00'
        })
      }),
      { params: Promise.resolve({ path: ['creator'] }) }
    )
    assert.equal(saved.status, 200)
    const caraCipher = await armor('paid note', [alice.publicKey, cara.publicKey])
    const unpaidInbox = await route.POST(
      browserRequest('messages/send', {
        method: 'POST',
        token: alice.token,
        body: JSON.stringify({ username: 'dmcara', ciphertext: caraCipher })
      }),
      { params: Promise.resolve({ path: ['messages', 'send'] }) }
    )
    assert.equal(unpaidInbox.status, 402)

    const ephemeral = await openpgp.generateKey({
      type: 'ecc',
      curve: 'curve25519',
      userIDs: [{ name: 'paid' }],
      format: 'armored'
    })
    const paidCipher = await armor('only after pay', [ephemeral.publicKey])
    const creatorWrap = await armor(ephemeral.privateKey, [cara.publicKey])
    const buyerWrap = await armor(ephemeral.privateKey, [alice.publicKey])
    // Cara messages Alice with a paid note. Alice has no inbox fee.
    const paidSend = await route.POST(
      browserRequest('messages/send', {
        method: 'POST',
        token: cara.token,
        body: JSON.stringify({
          username: 'dmalice',
          ciphertext: paidCipher,
          creatorWrap,
          buyerWrap,
          priceUsd: '4.00'
        })
      }),
      { params: Promise.resolve({ path: ['messages', 'send'] }) }
    )
    assert.equal(paidSend.status, 200)
    const paidConvo = String((await jsonOf(paidSend)).conversationId)
    const lockedThread = await jsonOf(
      await route.GET(browserRequest(`messages/c/${paidConvo}`, { token: alice.token }), {
        params: Promise.resolve({ path: ['messages', 'c', paidConvo] })
      })
    )
    const locked = (lockedThread.messages as Array<{ id: string; locked: boolean; ciphertext: string; wrap: string | null }>)[0]
    assert.equal(locked?.locked, true)
    assert.equal(locked?.ciphertext, '')
    assert.equal(locked?.wrap, null)

    setCreatorTestHooks({ price: async () => 200 })
    const quote = await route.POST(
      browserRequest('messages/unlock', {
        method: 'POST',
        token: alice.token,
        body: JSON.stringify({ messageId: locked?.id })
      }),
      { params: Promise.resolve({ path: ['messages', 'unlock'] }) }
    )
    assert.equal(quote.status, 200)
    const orderId = String((await jsonOf(quote)).id)
    const order = await db.sqlGet<{ amount_xmr: string }>('select amount_xmr from social_creator_orders where id = ?', [orderId])
    const txid = 'ef'.repeat(32)
    setCreatorTestHooks({
      price: async () => 200,
      verify: async () => ({
        paid: true,
        status: 'paid',
        reason: '',
        receivedXmr: Number(order?.amount_xmr),
        confirmations: 1,
        txid,
        nodesAgreed: 1
      })
    })
    const paid = await route.POST(
      browserRequest('pay/proof', {
        method: 'POST',
        token: alice.token,
        body: JSON.stringify({ orderId, txid, txKey: 'cd'.repeat(32) })
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(paid.status, 200)
    const openThread = await jsonOf(
      await route.GET(browserRequest(`messages/c/${paidConvo}`, { token: alice.token }), {
        params: Promise.resolve({ path: ['messages', 'c', paidConvo] })
      })
    )
    const opened = (openThread.messages as Array<{ locked: boolean; ciphertext: string; wrap: string | null }>)[0]
    assert.equal(opened?.locked, false)
    assert.match(opened?.ciphertext ?? '', /BEGIN PGP MESSAGE/)
    assert.match(opened?.wrap ?? '', /BEGIN PGP MESSAGE/)

    const inboxQuote = await route.POST(
      browserRequest('messages/inbox', { method: 'POST', token: bob.token, body: JSON.stringify({ username: 'dmcara' }) }),
      { params: Promise.resolve({ path: ['messages', 'inbox'] }) }
    )
    assert.equal(inboxQuote.status, 200)
    const inboxOrder = String((await jsonOf(inboxQuote)).id)

    const lockedAgain = await openpgp.generateKey({
      type: 'ecc',
      curve: 'curve25519',
      userIDs: [{ name: 'paid2' }],
      format: 'armored'
    })
    const secondPaid = await route.POST(
      browserRequest('messages/send', {
        method: 'POST',
        token: cara.token,
        body: JSON.stringify({
          username: 'dmbob',
          ciphertext: await armor('still locked', [lockedAgain.publicKey]),
          creatorWrap: await armor(lockedAgain.privateKey, [cara.publicKey]),
          buyerWrap: await armor(lockedAgain.privateKey, [bob.publicKey]),
          priceUsd: '4.00'
        })
      }),
      { params: Promise.resolve({ path: ['messages', 'send'] }) }
    )
    assert.equal(secondPaid.status, 200)
    const secondConvo = String((await jsonOf(secondPaid)).conversationId)
    const secondThread = await jsonOf(
      await route.GET(browserRequest(`messages/c/${secondConvo}`, { token: bob.token }), {
        params: Promise.resolve({ path: ['messages', 'c', secondConvo] })
      })
    )
    const stillLocked = (secondThread.messages as Array<{ id: string; locked: boolean }>).find(row => row.locked)
    assert.ok(stillLocked?.id)

    await db.sqlRun('update social_users set creator_admin_disabled = 1 where username = ?', ['dmcara'])

    const freeWhileDisabled = await route.POST(
      browserRequest('messages/send', {
        method: 'POST',
        token: bob.token,
        body: JSON.stringify({ username: 'dmcara', ciphertext: await armor('hello anyway', [bob.publicKey, cara.publicKey]) })
      }),
      { params: Promise.resolve({ path: ['messages', 'send'] }) }
    )
    assert.equal(freeWhileDisabled.status, 200)

    const inboxWhileDisabled = await route.POST(
      browserRequest('messages/inbox', { method: 'POST', token: alice.token, body: JSON.stringify({ username: 'dmcara' }) }),
      { params: Promise.resolve({ path: ['messages', 'inbox'] }) }
    )
    assert.equal(inboxWhileDisabled.status, 400)
    assert.equal((await jsonOf(inboxWhileDisabled)).error, 'This creator is not selling access.')

    const unlockWhileDisabled = await route.POST(
      browserRequest('messages/unlock', {
        method: 'POST',
        token: bob.token,
        body: JSON.stringify({ messageId: stillLocked?.id })
      }),
      { params: Promise.resolve({ path: ['messages', 'unlock'] }) }
    )
    assert.equal(unlockWhileDisabled.status, 400)
    assert.equal((await jsonOf(unlockWhileDisabled)).error, 'This creator is not selling access.')
    const newOrders = await db.sqlGet<{ n: number }>(
      `select count(*) as n from social_creator_orders where kind = 'dm' and message_id = ?`,
      [stillLocked?.id]
    )
    assert.equal(Number(newOrders?.n ?? 0), 0)

    let matched = false
    setCreatorTestHooks({
      price: async () => 200,
      verify: async () => {
        matched = true
        return { paid: true, status: 'paid', reason: '', receivedXmr: 1, confirmations: 1, txid: '44'.repeat(32), nodesAgreed: 1 }
      }
    })
    const proofWhileDisabled = await route.POST(
      browserRequest('pay/proof', {
        method: 'POST',
        token: bob.token,
        body: JSON.stringify({ orderId: inboxOrder, txid: '44'.repeat(32), txKey: 'cd'.repeat(32) })
      }),
      { params: Promise.resolve({ path: ['pay', 'proof'] }) }
    )
    assert.equal(proofWhileDisabled.status, 400)
    assert.equal((await jsonOf(proofWhileDisabled)).error, 'This creator is not selling access.')
    assert.equal(matched, false)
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
  }
})
