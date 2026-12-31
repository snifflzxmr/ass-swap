import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { checkTxKey, picoToXmr, type PayPublicTx } from '../src/lib/pay/check-tx-key.ts'
import { checkPaymentProof, generateOutProof } from '../src/lib/tools/tx-proof.ts'
import { scalarmultBase } from '../src/lib/pay/crypto.ts'
import { encodeStandardAddress } from '../src/lib/paper-wallet/crypto.ts'
import { scorePrivacy } from '../src/lib/tools/privacy-check.ts'
import { inspectPhoto, scrubPhotoLossless } from '../src/lib/tools/photo-meta.ts'
import { decryptPgpMessage, encryptPgpMessage, generatePgpKey, inspectPgpKey, signPgpMessage, verifyPgpMessage } from '../src/lib/tools/pgp.ts'
import { checkLockerHealth, encryptLocker, inspectLocker } from '../src/lib/tools/locker.ts'
import { decodeDropFragment, encodeDropFragment, decryptDropChunk, encryptDropChunk, newDropSecret, unwrapDropSecret, wrapDropSecret } from '../src/lib/tools/drop-crypto.ts'
import { decodeInboxCapability, decodeSeedCapability, encodeInboxCapability, encodeSeedCapability } from '../src/lib/tools/seed-capability.ts'
import { contentSecurityPolicy, documentSecurityHeaders } from '../src/lib/security-headers.ts'
import { markdownForPage } from '../src/lib/agent/markdown-pages.ts'

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/pay/mainnet-subaddress.json', import.meta.url), 'utf8')) as PayPublicTx
const ADDRESS = '8BSmATdC5om2BwxNFBoXkUa2hN8SYKoWmDw5BBJpNEakica1nh2RHVtSBR2NZpccocVCooNmrRho21quPbzaReRHDsz8q1H'
const TXKEY = '64ad5215d1e849aa3429da7f315052ce9a196da5491257ecbf0b652ce2b3e401'
const STANDARD = '44AFFq5kSiGBoZ4NMDwYtN18obc8AemS33DBLWs3H7otXft3XjrpDtQGv7SqSsaBYBb98uNbr2VBBEt7f2wfn3RVGQBEP3A'

function jpegWithGps(): Uint8Array {
  // Minimal JPEG: SOI, APP1 Exif with a tiny TIFF IFD that carries a GPS pointer is hard;
  // this builds SOI + APP1 "Exif\0\0" + MM TIFF with GPS IFD at a fixed offset, then SOS/EOI.
  const tiff = new Uint8Array(8 + 2 + 12 + 4 + 2 + 12 * 4 + 4 + 24 + 24)
  tiff.set([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08])
  // IFD0 at 8: 1 entry, GPS pointer 0x8825 type LONG count 1 value = offset of GPS IFD
  tiff[8] = 0
  tiff[9] = 1
  tiff[10] = 0x88
  tiff[11] = 0x25
  tiff[12] = 0
  tiff[13] = 4
  tiff[14] = 0
  tiff[15] = 0
  tiff[16] = 0
  tiff[17] = 1
  const gpsOff = 8 + 2 + 12 + 4
  tiff[18] = 0
  tiff[19] = 0
  tiff[20] = 0
  tiff[21] = gpsOff
  tiff[22] = 0
  tiff[23] = 0
  tiff[24] = 0
  tiff[25] = 0
  // GPS IFD: 4 entries LatRef, Lat, LonRef, Lon
  let o = gpsOff
  tiff[o] = 0
  tiff[o + 1] = 4
  o += 2
  const writeEntry = (tag: number, type: number, count: number, value: number) => {
    tiff[o] = (tag >> 8) & 0xff
    tiff[o + 1] = tag & 0xff
    tiff[o + 2] = (type >> 8) & 0xff
    tiff[o + 3] = type & 0xff
    tiff[o + 4] = (count >> 24) & 0xff
    tiff[o + 5] = (count >> 16) & 0xff
    tiff[o + 6] = (count >> 8) & 0xff
    tiff[o + 7] = count & 0xff
    tiff[o + 8] = (value >> 24) & 0xff
    tiff[o + 9] = (value >> 16) & 0xff
    tiff[o + 10] = (value >> 8) & 0xff
    tiff[o + 11] = value & 0xff
    o += 12
  }
  const latOff = gpsOff + 2 + 48 + 4
  const lonOff = latOff + 24
  writeEntry(1, 2, 2, 0x4e000000) // N
  writeEntry(2, 5, 3, latOff)
  writeEntry(3, 2, 2, 0x57000000) // W
  writeEntry(4, 5, 3, lonOff)
  tiff[o] = 0
  tiff[o + 1] = 0
  tiff[o + 2] = 0
  tiff[o + 3] = 0
  const writeRat = (at: number, n: number, d: number) => {
    tiff[at] = (n >> 24) & 0xff
    tiff[at + 1] = (n >> 16) & 0xff
    tiff[at + 2] = (n >> 8) & 0xff
    tiff[at + 3] = n & 0xff
    tiff[at + 4] = (d >> 24) & 0xff
    tiff[at + 5] = (d >> 16) & 0xff
    tiff[at + 6] = (d >> 8) & 0xff
    tiff[at + 7] = d & 0xff
  }
  writeRat(latOff, 37, 1)
  writeRat(latOff + 8, 46, 1)
  writeRat(latOff + 16, 0, 1)
  writeRat(lonOff, 122, 1)
  writeRat(lonOff + 8, 25, 1)
  writeRat(lonOff + 16, 0, 1)

  const exif = new Uint8Array(6 + tiff.length)
  exif.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00])
  exif.set(tiff, 6)
  const app1Len = exif.length + 2
  const jpeg = new Uint8Array(2 + 2 + 2 + exif.length + 2 + 2)
  jpeg.set([0xff, 0xd8, 0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff])
  jpeg.set(exif, 6)
  jpeg.set([0xff, 0xd9], 6 + exif.length)
  return jpeg
}

test('the published mainnet tx key still pays 0.2 XMR, and a wrong key does not', () => {
  const good = checkTxKey({ tx: FIXTURE, txKey: TXKEY, address: ADDRESS })
  assert.equal('error' in good, false)
  if ('error' in good) return
  assert.equal(picoToXmr(good.receivedPico), '0.2')
  const bad = checkTxKey({ tx: FIXTURE, txKey: '01' + '00'.repeat(31), address: ADDRESS })
  assert.equal('error' in bad, false)
  if (!('error' in bad)) assert.equal(bad.receivedPico, 0n)
  const other = checkTxKey({ tx: FIXTURE, txKey: TXKEY, address: STANDARD })
  assert.equal('error' in other, false)
  if (!('error' in other)) assert.equal(other.receivedPico, 0n)
})

test('OutProofV2 round-trips on a matching key, and a tampered proof fails', () => {
  const refused = generateOutProof({ tx: FIXTURE, txKey: TXKEY, address: ADDRESS, message: 'toolkit' })
  assert.equal(typeof refused === 'object' && 'error' in refused, true)

  const secret = new Uint8Array(32)
  secret[0] = 9
  const viewSecret = new Uint8Array(32)
  viewSecret[0] = 11
  const spendSecret = new Uint8Array(32)
  spendSecret[0] = 13
  const view = scalarmultBase(viewSecret)
  const spend = scalarmultBase(spendSecret)
  const txPub = scalarmultBase(secret)
  assert.ok(view && spend && txPub)
  const address = encodeStandardAddress(spend, view)
  const tx = {
    ...FIXTURE,
    extra: [1, ...txPub]
  }
  const proof = generateOutProof({ tx, txKey: Buffer.from(secret).toString('hex'), address, message: 'toolkit' })
  assert.equal(typeof proof, 'string')
  if (typeof proof !== 'string') return
  const checked = checkPaymentProof({ tx, address, proof, message: 'toolkit' })
  assert.equal('error' in checked, false)
  const tampered = checkPaymentProof({ tx, address, proof: proof.slice(0, -2) + '11', message: 'toolkit' })
  assert.equal('error' in tampered, true)
})

test('the privacy self-check scores answers and never needs a key', () => {
  const weak = scorePrivacy({
    node: 'remote',
    network: 'clear',
    addresses: 'reuse',
    wallet: 'unknown',
    kyc: 'kyc',
    churn: 'sometimes',
    metadata: 'public',
    device: 'cloud'
  })
  assert.equal(weak.band, 'weak')
  assert.ok(weak.fixes.length > 0)
  const strong = scorePrivacy({
    node: 'own',
    network: 'tor',
    addresses: 'fresh',
    wallet: 'official',
    kyc: 'nokyc',
    churn: 'no',
    metadata: 'quiet',
    device: 'offline'
  })
  assert.equal(strong.band, 'strong')
  assert.equal(strong.fixes.length, 0)
})

test('the photo scrubber finds GPS and removes it from a JPEG', () => {
  const jpeg = jpegWithGps()
  const before = inspectPhoto(jpeg)
  assert.equal(before.kind, 'jpeg')
  assert.equal(before.findings.some(finding => finding.label === 'GPS'), true)
  const after = scrubPhotoLossless(jpeg)
  assert.equal('error' in after, false)
  if ('error' in after) return
  const again = inspectPhoto(after.bytes)
  assert.equal(again.findings.some(finding => finding.label === 'GPS'), false)
})

test('PGP generate, encrypt, decrypt, sign, and verify stay local', async () => {
  const keys = await generatePgpKey({ name: 'Toolkit', email: '', passphrase: 'correct horse' })
  const cipher = await encryptPgpMessage(keys.publicKey, 'hello toolkit')
  assert.equal(await decryptPgpMessage(keys.privateKey, 'correct horse', cipher), 'hello toolkit')
  const signed = await signPgpMessage(keys.privateKey, 'correct horse', 'hello toolkit')
  const good = await verifyPgpMessage(keys.publicKey, signed)
  assert.equal(good.ok, true)
  const bad = await verifyPgpMessage(keys.publicKey, signed.replace('hello toolkit', 'hello toolkit!'))
  assert.equal(bad.ok, false)
  const info = await inspectPgpKey(keys.publicKey)
  assert.equal(info.fingerprint, keys.fingerprint)
  assert.match(info.algorithm.toLowerCase() + info.bits.toLowerCase(), /eddsa|ed25519|curve25519|ecdh/)
})

test('the toolkit is linked, log-free, and never asks for a seed', async () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  assert.match(read('src/components/global-menu/global-menu.tsx'), /hrefFor\('\/tools'\)/)
  assert.match(read('src/components/footer/footer.tsx'), /requestSiteHref\('\/tools'\)/)
  assert.match(read('src/app/sitemap.ts'), /\/tools/)
  assert.match(read('src/app/tools/page.tsx'), /\/paper-wallet/)
  assert.match(read('src/components/tools/toolkit-logo.tsx'), /aria-label/)
  assert.match(read('src/components/tools/toolkit-logo.tsx'), /no-tracking eye/)
  assert.equal(read('src/components/tools/toolkit-logo.tsx').includes('shield-lock'), false)
  assert.equal(read('src/components/tools/toolkit-logo.tsx').includes('keyhole-seal'), false)
  assert.equal(read('src/components/tools/toolkit-logo.tsx').includes('clover'), false)
  assert.match(read('public/menu-toolkit.svg'), /no-tracking eye/)
  assert.equal(read('src/app/tools/page.tsx').includes('Logo concepts'), false)
  assert.match(read('src/app/tools/page.tsx'), /MONERO_EXPLORER_URL/)
  assert.equal(read('src/app/tools/page.tsx').includes('requestSiteHref'), false)
  assert.match(read('src/app/tools/page.tsx'), /SiteAnchor href=\{tool\.href\}/)
  assert.match(read('src/app/tools/page.tsx'), /SiteAnchor href="\/node"/)
  assert.match(read('src/lib/tools/argon2-kdf.ts'), /argon2-worker/)
  assert.match(read('src/components/tools/personal-vault.tsx'), /Cancel/)
  assert.match(read('src/components/tools/file-locker.tsx'), /does not need WebAssembly/)
  assert.equal(read('src/app/api/tools/tx/route.ts').includes('console.'), false)
  assert.match(read('src/app/api/tools/tx/route.ts'), /Send only the transaction id/)
  assert.match(read('src/components/tools/tx-checker.tsx'), /never asks for a seed phrase/)
  assert.match(read('src/components/tools/pgp-tools.tsx'), /Clear all/)
  assert.equal(read('src/components/tools/pgp-tools.tsx').includes('localStorage'), false)
  assert.equal(read('src/components/tools/photo-scrubber.tsx').includes('fetch('), false)
  for (const path of [
    'src/components/tools/photo-scrubber.tsx',
    'src/components/tools/file-locker.tsx',
    'src/components/tools/file-drop.tsx',
    'src/components/tools/vault-dashboard.tsx',
    'src/components/tools/personal-vault.tsx'
  ]) {
    assert.match(read(path), /ToolkitFileButton/)
    assert.equal(read(path).includes('type="file"'), false)
  }
  assert.match(read('src/components/tools/toolkit-file-button.tsx'), /type="file"/)
  assert.match(read('src/components/tools/toolkit-file-button.tsx'), /sr-only/)
  assert.match(read('src/components/tools/personal-vault.tsx'), /Select keyfile/)
  assert.match(read('src/components/tools/personal-vault.tsx'), /Import vault/)
  assert.match(read('src/components/tools/toolkit-how.tsx'), /How this works \/ Technical details/)
  assert.match(read('src/components/tools/personal-vault.tsx'), /ML-KEM-768/)
  assert.match(read('src/components/tools/distributed-storage.tsx'), /Torrent-powered \/ distributed storage/)
  assert.match(read('src/components/tools/distributed-storage.tsx'), /Katana anchor/)
  assert.match(read('src/lib/tools/seeder-inbox.ts'), /NEXT_PUBLIC_SEEDER_INBOX/)
  assert.match(read('src/components/tools/distributed-storage.tsx'), /No seeder invite is needed to store/)
  assert.match(read('src/components/tools/distributed-storage.tsx'), /Encrypting locally/)
  assert.match(read('src/components/tools/distributed-storage.tsx'), /Seeding from this tab/)
  assert.match(read('src/components/tools/distributed-storage.tsx'), /Connecting to your Katana anchor/)
  assert.match(read('src/components/tools/distributed-storage.tsx'), /Katana anchor is seeding your file/)
  assert.match(read('src/components/tools/distributed-storage.tsx'), /Only live in this tab/)
  assert.match(read('src/components/tools/distributed-storage.tsx'), /Connecting to peers/)
  assert.match(read('src/lib/tools/webtorrent-browser.ts'), /No copy of this file answered/)
  assert.equal(read('src/lib/tools/seeder-inbox.ts').includes('inbox1.'), false)
  assert.equal(read('.env.example').includes('inbox1.'), false)
  assert.equal(read('src/components/tools/distributed-storage.tsx').includes('IPFS'), false)
  assert.equal(read('seeder/README.md').includes('Kubo'), false)
  assert.equal(read('seeder/src/daemon.mjs').includes('SEEDER_IPFS'), false)
  assert.match(read('src/components/tools/distributed-storage.tsx'), /ToolkitFileButton/)
  assert.equal(read('src/components/tools/distributed-storage.tsx').includes('type="file"'), false)
  assert.equal(read('src/app/api/tools/tx/route.ts').includes('ipfs'), false)
  assert.match(read('src/components/tools/file-drop.tsx'), /URL fragment/)
  const md = await markdownForPage('/tools')
  assert.match(md ?? '', /Privacy Toolkit/)
})

test('locker round-trip, tamper, truncate, and weak params', async () => {
  const plain = new TextEncoder().encode('vault health')
  const packed = await encryptLocker('correct horse battery', { name: 'note.txt', type: 'text/plain', size: plain.length }, plain)
  const healthy = await checkLockerHealth(packed, 'correct horse battery')
  assert.equal(healthy.unlock, 'Healthy')
  const flipped = packed.slice()
  flipped[flipped.length - 3] ^= 1
  const tampered = await checkLockerHealth(flipped, 'correct horse battery')
  assert.equal(['Tampered', 'Wrong key', 'Corrupted'].includes(tampered.unlock), true)
  const truncated = await checkLockerHealth(packed.subarray(0, packed.length - 12), 'correct horse battery')
  assert.equal(truncated.unlock, 'Truncated')
  const weak = await encryptLocker('correct horse battery', { name: 'note.txt', type: 'text/plain', size: plain.length }, plain, { memory: 1024, time: 1, version: 0 })
  const inspect = inspectLocker(weak)
  assert.equal(inspect.reencrypt, true)
  const wrong = await checkLockerHealth(packed, 'nope')
  assert.equal(wrong.unlock, 'Wrong key')
})

test('drop chunks authenticate and the fragment carries the key', async () => {
  const secret = newDropSecret()
  const packet = encryptDropChunk(secret, 1, false, new TextEncoder().encode('chunk'))
  assert.equal(new TextDecoder().decode(decryptDropChunk(secret, 1, false, packet)), 'chunk')
  packet[packet.length - 1] ^= 1
  assert.throws(() => decryptDropChunk(secret, 1, false, packet))
  const fragment = encodeDropFragment('0123456789abcdef', secret)
  assert.equal(decodeDropFragment('#' + fragment)?.sessionId, '0123456789abcdef')
  const seed = newDropSecret()
  const seeded = encodeDropFragment('0123456789abcdef', secret, seed)
  assert.equal(decodeDropFragment('#' + seeded)?.seedSecret?.length, 32)
  const wrapped = await wrapDropSecret(secret, 'drop passphrase')
  assert.equal(wrapped[0], 2)
  assert.deepEqual(await unwrapDropSecret(wrapped, 'drop passphrase'), secret)
  assert.equal(decodeSeedCapability(encodeSeedCapability('0123456789abcdef', seed))?.sessionId, '0123456789abcdef')
  assert.equal(decodeInboxCapability(encodeInboxCapability('fedcba9876543210', seed))?.sessionId, 'fedcba9876543210')
})

test('toolkit routes use a stricter CSP and no-referrer', () => {
  const previous = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    const csp = contentSecurityPolicy(false, 'abc', true)
    const script = csp.split(';').map(part => part.trim()).find(part => part.startsWith('script-src ')) || ''
    assert.equal(script.includes("'unsafe-inline'"), false)
    assert.equal(script.includes("'unsafe-eval'"), false)
    assert.match(csp, /base-uri 'none'/)
    assert.match(csp, /object-src 'none'/)
    const headers = Object.fromEntries(documentSecurityHeaders(false, 'abc', '/tools/locker').map(header => [header.key, header.value]))
    assert.equal(headers['Referrer-Policy'], 'no-referrer')
    assert.equal(headers['Strict-Transport-Security'], 'max-age=63072000')
    assert.equal(headers['X-Frame-Options'], 'DENY')
  } finally {
    process.env.NODE_ENV = previous
  }
})
