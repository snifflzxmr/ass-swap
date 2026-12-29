import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { TEST_XMR_ADDRESS } from './bazaar-fixtures.ts'
import { isPublicSocialPath } from '../src/lib/social/gate.ts'
import { acceptsPayment, setVerifiedTestHooks, startVerifiedOrder, submitVerifiedProof, txHash, xmrForUsd } from '../src/lib/social/verified.ts'
import { hasPaidBadge } from '../src/lib/social/auth.ts'

const dbPath = `/tmp/social-verified-${process.pid}.sqlite`

function resetDbFiles() {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      unlinkSync(`${dbPath}${suffix}`)
    } catch {
      // Fresh file.
    }
  }
}

test('verified checkout stays behind sign-in', () => {
  assert.equal(isPublicSocialPath('/social/verified'), false)
  assert.equal(hasPaidBadge({ username: 'snifflz', paid_verified: 0, is_banned: 0 }), true)
  assert.equal(hasPaidBadge({ username: 'alice', paid_verified: 1, is_banned: 1 }), false)
})

test('verified badge uses same-origin raster assets', () => {
  const source = readFileSync(join(process.cwd(), 'src/components/social/paid-badge.tsx'), 'utf8')
  assert.equal(source.includes('<svg'), false)
  assert.match(source, /alt="Verified"/)
  assert.match(source, /title="Verified: paid with Monero"/)
  for (const size of [24, 32, 44, 66, 96, 256, 512]) {
    assert.equal(existsSync(join(process.cwd(), `public/social/verified-badge-${size}.webp`)), true)
    assert.equal(existsSync(join(process.cwd(), `public/social/verified-badge-${size}.png`)), true)
    assert.match(source, new RegExp(`/social/verified-badge-${size}\\.webp`))
    assert.match(source, new RegExp(`/social/verified-badge-${size}\\.png`))
  }
  assert.equal(existsSync(join(process.cwd(), 'public/social/verified-badge-64.webp')), false)
  assert.equal(source.includes('drop-shadow'), false)
})

test('quote lock, underpayment, and txid reuse', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  const previousAddress = process.env.SOCIAL_VERIFIED_XMR_ADDRESS
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  process.env.SOCIAL_VERIFIED_XMR_ADDRESS = TEST_XMR_ADDRESS
  resetDbFiles()
  try {
    const db = await import('../src/lib/social/db.ts')
    const route = await import('../src/app/api/social/[...path]/route.ts')
    await db.socialStore()
    await db.sqlRun(
      `insert into social_users (id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, created_at, paid_verified)
       values ('usr_alice', 'alice', 'key', 'ABCD', '', 0, ?, 0)`,
      [db.nowIso()]
    )
    const user = {
      id: 'usr_alice',
      username: 'alice',
      pgp_public_key: 'key',
      pgp_fingerprint: 'ABCD',
      bio: '',
      is_banned: 0,
      ban_reason: null,
      created_at: db.nowIso(),
      paid_verified: 0
    }

    let price = 200
    setVerifiedTestHooks({ price: async () => price })
    const first = await startVerifiedOrder(user)
    assert.equal(first.amount_xmr, xmrForUsd(10, 200))
    price = 100
    const locked = await startVerifiedOrder(user)
    assert.equal(locked.id, first.id)
    assert.equal(locked.amount_xmr, first.amount_xmr)

    assert.equal(acceptsPayment(Number(first.amount_xmr) * 0.979, first.amount_xmr), false)
    assert.equal(acceptsPayment(Number(first.amount_xmr) * 0.98, first.amount_xmr), true)

    const txid = 'ab'.repeat(32)
    const txKey = 'cd'.repeat(32)
    setVerifiedTestHooks({
      price: async () => price,
      verify: async () => ({
        paid: true,
        status: 'paid',
        reason: '',
        receivedXmr: Number(first.amount_xmr) * 0.97,
        confirmations: 2,
        txid,
        nodesAgreed: 1
      })
    })
    await assert.rejects(() => submitVerifiedProof(user, txid, txKey), /does not match/)

    setVerifiedTestHooks({
      price: async () => price,
      verify: async () => ({
        paid: true,
        status: 'paid',
        reason: '',
        receivedXmr: Number(first.amount_xmr),
        confirmations: 1,
        txid,
        nodesAgreed: 1
      })
    })
    const paid = await submitVerifiedProof(user, txid, txKey)
    assert.equal(paid.status, 'verified')
    const stored = await db.sqlGet<{ paid_verified: number }>('select paid_verified from social_users where id = ?', [user.id])
    assert.equal(Number(stored?.paid_verified), 1)
    const hashRow = await db.sqlGet<{ tx_hash: string }>('select tx_hash from social_verified_tx where tx_hash = ?', [txHash(txid)])
    assert.equal(hashRow?.tx_hash, txHash(txid))
    const leaked = await db.sqlGet<{ address: string }>('select address from social_verified_orders where id = ?', [first.id])
    assert.equal(leaked?.address, TEST_XMR_ADDRESS)

    await db.sqlRun('update social_users set paid_verified = 0 where id = ?', [user.id])
    await db.sqlRun(`update social_verified_orders set status = 'waiting' where id = ?`, [first.id])
    await assert.rejects(() => submitVerifiedProof(user, txid, txKey), /already used/)

    const gated = await route.POST(
      new Request('http://127.0.0.1/api/social/verified/start', {
        method: 'POST',
        headers: {
          origin: 'http://127.0.0.1',
          host: '127.0.0.1',
          'sec-fetch-site': 'same-origin',
          accept: 'application/json',
          'content-type': 'application/json'
        },
        body: '{}'
      }),
      { params: Promise.resolve({ path: ['verified', 'start'] }) }
    )
    assert.equal(gated.status, 401)
  } finally {
    setVerifiedTestHooks({})
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
    if (previousAddress === undefined) delete process.env.SOCIAL_VERIFIED_XMR_ADDRESS
    else process.env.SOCIAL_VERIFIED_XMR_ADDRESS = previousAddress
  }
})
