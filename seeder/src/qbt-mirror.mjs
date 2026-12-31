import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const PIECE = 256 * 1024

export function readMirrorConfig(env = process.env) {
  const root = join(homedir(), 'leprechaun-seeder', 'qbt')
  const dataDir = env.SEEDER_QBT_DATA_DIR || join(root, 'data')
  return {
    enabled: env.SEEDER_QBT_MIRROR === '1',
    dataDir,
    watchDir: env.SEEDER_QBT_WATCH_DIR || join(root, 'watch'),
    savePath: env.SEEDER_QBT_SAVE_PATH || dataDir,
    category: env.SEEDER_QBT_CATEGORY || 'leprechaun-seeder'
  }
}

function bencode(value) {
  if (typeof value === 'number') return Buffer.from(`i${value}e`)
  if (typeof value === 'string') value = Buffer.from(value)
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    const bytes = Buffer.from(value)
    return Buffer.concat([Buffer.from(`${bytes.length}:`), bytes])
  }
  if (Array.isArray(value)) return Buffer.concat([Buffer.from('l'), ...value.map(bencode), Buffer.from('e')])
  const keys = Object.keys(value).sort()
  return Buffer.concat([Buffer.from('d'), ...keys.flatMap(key => [bencode(key), bencode(value[key])]), Buffer.from('e')])
}

export function torrentFor(name, bytes) {
  const pieces = []
  for (let offset = 0; offset < bytes.length; offset += PIECE) {
    pieces.push(createHash('sha1').update(bytes.subarray(offset, Math.min(bytes.length, offset + PIECE))).digest())
  }
  if (!pieces.length) pieces.push(createHash('sha1').update(Buffer.alloc(0)).digest())
  const info = {
    length: bytes.length,
    name,
    'piece length': PIECE,
    pieces: Buffer.concat(pieces)
  }
  return bencode({ info })
}

function paths(config, id) {
  const file = `${id}.lepdrop`
  return {
    file,
    data: join(config.dataDir, file),
    saved: join(config.savePath, file),
    torrent: join(config.watchDir, `${id}.torrent`)
  }
}

export function mirrorShare(config, id, bytes) {
  if (!config.enabled) return
  if (!/^[0-9a-f]{16}$/.test(id)) throw new Error('bad id')
  mkdirSync(config.dataDir, { recursive: true, mode: 0o700 })
  mkdirSync(config.watchDir, { recursive: true, mode: 0o700 })
  mkdirSync(config.savePath, { recursive: true, mode: 0o700 })
  const target = paths(config, id)
  writeFileSync(target.data, bytes, { mode: 0o600 })
  if (target.saved !== target.data) copyFileSync(target.data, target.saved)
  // The watch folder receives only the torrent. qBittorrent is configured to
  // save this category into savePath, separate from personal torrents.
  writeFileSync(target.torrent, torrentFor(target.file, Buffer.from(bytes)), { mode: 0o600 })
}

export function unmirrorShare(config, id) {
  if (!config.enabled) return
  const target = paths(config, id)
  rmSync(target.data, { force: true })
  rmSync(target.saved, { force: true })
  rmSync(target.torrent, { force: true })
}
