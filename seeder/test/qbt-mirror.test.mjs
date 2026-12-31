import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { mirrorShare, readMirrorConfig, unmirrorShare } from '../src/qbt-mirror.mjs'

test('the qBittorrent mirror writes ciphertext only into the dedicated folders', () => {
  const root = mkdtempSync(join(tmpdir(), 'qbt-'))
  const personal = join(root, 'personal-torrents')
  const config = readMirrorConfig({
    SEEDER_QBT_MIRROR: '1',
    SEEDER_QBT_DATA_DIR: join(root, 'data'),
    SEEDER_QBT_WATCH_DIR: join(root, 'watch'),
    SEEDER_QBT_SAVE_PATH: join(root, 'save'),
    SEEDER_QBT_CATEGORY: 'leprechaun-seeder'
  })
  const blob = Buffer.concat([Buffer.from('LEPDROP1'), Buffer.from('ciphertext-only')])
  mirrorShare(config, '0123456789abcdef', blob)
  assert.equal(readFileSync(join(config.dataDir, '0123456789abcdef.lepdrop')).subarray(0, 8).toString(), 'LEPDROP1')
  assert.equal(readFileSync(join(config.savePath, '0123456789abcdef.lepdrop')).equals(blob), true)
  const torrent = readFileSync(join(config.watchDir, '0123456789abcdef.torrent'))
  assert.equal(torrent.subarray(0, 1).toString(), 'd')
  assert.equal(torrent.includes(Buffer.from('0123456789abcdef.lepdrop')), true)
  assert.equal(readdirSync(config.watchDir).join(','), '0123456789abcdef.torrent')
  assert.throws(() => readdirSync(personal))
  unmirrorShare(config, '0123456789abcdef')
  assert.equal(readdirSync(config.watchDir).length, 0)
  assert.equal(readdirSync(config.dataDir).length, 0)
})

test('the mirror stays off unless the flag is set', () => {
  const config = readMirrorConfig({})
  assert.equal(config.enabled, false)
  assert.match(config.watchDir, /leprechaun-seeder\/qbt\/watch$/)
  assert.equal(config.category, 'leprechaun-seeder')
})
