import assert from 'node:assert/strict'
import test from 'node:test'
import { unlinkSync } from 'node:fs'
import { insertTestUser, TEST_XMR_ADDRESS } from './bazaar-fixtures.ts'
import { isPublicSocialPath, safeSocialReturnPath } from '../src/lib/social/gate.ts'
import {
  listingPreviewForBody,
  parseBazaarListingUrl,
  shareComposerText,
  shareIntentPath
} from '../src/lib/social/bazaar-listing.ts'

const dbPath = `/tmp/social-bazaar-share-${process.pid}.sqlite`
const LISTING = 'https://www.leprechaunswap.io/bazaar/listing/lst_sharecard001'

function resetDbFiles() {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      unlinkSync(`${dbPath}${suffix}`)
    } catch {
      // Fresh file.
    }
  }
}

test('listing share URLs, intent, and gating stay on Social', () => {
  assert.equal(parseBazaarListingUrl(LISTING)?.id, 'lst_sharecard001')
  assert.equal(parseBazaarListingUrl('https://market.leprechaunswap.io/listing/lst_sharecard001')?.id, 'lst_sharecard001')
  assert.equal(
    parseBazaarListingUrl('http://leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion/bazaar/listing/lst_sharecard001')?.id,
    'lst_sharecard001'
  )
  assert.equal(parseBazaarListingUrl('javascript:alert(1)'), null)
  assert.equal(parseBazaarListingUrl('https://evil.example/bazaar/listing/lst_sharecard001'), null)
  assert.equal(parseBazaarListingUrl('https://www.leprechaunswap.io/bazaar/seller/oak'), null)
  assert.equal(shareIntentPath(LISTING), `/social/share?url=${encodeURIComponent(LISTING)}`)
  assert.match(shareComposerText(LISTING) ?? '', /Looking at this on Leprechaun Bazaar/)
  assert.equal(isPublicSocialPath('/social/share'), false)
  assert.equal(safeSocialReturnPath(`/social/share?url=${encodeURIComponent(LISTING)}`), `/social/share?url=${encodeURIComponent(LISTING)}`)
  assert.equal(safeSocialReturnPath('https://evil.example/social'), '/social')
})

test('a missing listing does not build a preview card', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  resetDbFiles()
  try {
    const db = await import('../src/lib/bazaar/db.ts')
    await db.bazaarStore()
    await insertTestUser(db, { id: 'usr_share_seller01', username: 'share_seller' })
    await db.sqlRun(
      `insert into listings (id, seller_id, title, summary, description, category, delivery_type, price_xmr, payment_direct, payment_escrow, xmr_address, status, created_at)
       values (?, ?, ?, ?, ?, 'products', 'physical', '0.25', 1, 0, ?, 'active', ?)`,
      ['lst_sharecard001', 'usr_share_seller01', 'Leaf tin', 'A tin.', 'A tin of tea.', TEST_XMR_ADDRESS, new Date().toISOString()]
    )
    const live = await listingPreviewForBody(`See ${LISTING}`)
    assert.equal(live?.title, 'Leaf tin')
    assert.equal(live?.priceXmr, '0.25')
    assert.equal(await listingPreviewForBody('See https://www.leprechaunswap.io/bazaar/listing/lst_missinglisting'), null)
  } finally {
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
  }
})
