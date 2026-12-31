import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { rawCid } from '../src/ipfs-pin.mjs'
import { openPinStore } from '../src/pin-store.mjs'
import { readTorrentConfig, startTorrentAnchor } from '../src/torrent-anchor.mjs'
import WebTorrent from 'webtorrent'

test('raw CID matches the browser encoder', () => {
  assert.equal(rawCid(Buffer.from('LEPVAULT-test-bytes')), 'bafkreieqbsc2scxaeqrwlju2xjnpbwqtm7ebxpragg375c5uav3osifhii')
})

test('pin store keeps ciphertext until it is removed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pins-'))
  const store = openPinStore(dir, { quotaBytes: 10_000, maxFileBytes: 5_000 })
  const bytes = Buffer.from('LEPVAULTciphertext')
  store.put('0123456789abcdef', bytes, rawCid(bytes), 'ab'.repeat(32))
  assert.equal(store.get('0123456789abcdef').meta.cid, rawCid(bytes))
  store.remove('0123456789abcdef')
  assert.equal(store.get('0123456789abcdef'), null)
})

test('the WebTorrent anchor seeds ciphertext a second client can fetch', async () => {
  const anchor = startTorrentAnchor({
    ...readTorrentConfig({ SEEDER_TORRENT: '1', SEEDER_TRACKER: '1', SEEDER_TRACKER_PORT: '28742', SEEDER_TRACKER_HOST: '127.0.0.1' })
  })
  const bytes = Buffer.from('LEPVAULThybrid-ciphertext')
  await new Promise(resolve => setTimeout(resolve, 300))
  anchor.seed('0123456789abcdef', bytes)
  const infoHash = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('seed timeout')), 15000)
    const wait = setInterval(() => {
      const row = anchor.status()[0]
      if (row?.infoHash) {
        clearInterval(wait)
        clearTimeout(timer)
        resolve(row.infoHash)
      }
    }, 100)
  })
  const leecher = new WebTorrent({ dht: false, lsd: false, utPex: false, natUpnp: false, natPmp: false })
  const fetched = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('fetch timeout')), 20000)
    leecher.add(`magnet:?xt=urn:btih:${infoHash}&tr=${encodeURIComponent('ws://127.0.0.1:28742')}`, torrent => {
      torrent.on('done', () => {
        clearTimeout(timer)
        torrent.files[0].arrayBuffer().then(buffer => resolve(Buffer.from(buffer)), reject)
      })
    })
  })
  assert.equal(fetched.toString(), bytes.toString())
  await new Promise(resolve => leecher.destroy(resolve))
  anchor.close()
})
