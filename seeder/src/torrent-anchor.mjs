import { createServer as createHttpsServer } from 'node:https'
import { readFileSync } from 'node:fs'
import { Server } from 'bittorrent-tracker'
import WebTorrent from 'webtorrent'

const PIECE = 256 * 1024

export const PUBLIC_WEBTORRENT_TRACKERS = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.webtorrent.dev',
  'wss://tracker.btorrent.xyz'
]

export function readTorrentConfig(env = process.env) {
  const announce = (env.SEEDER_TRACKER_ANNOUNCE || '').trim()
  return {
    enabled: env.SEEDER_TORRENT === '1',
    tracker: env.SEEDER_TRACKER === '1',
    host: env.SEEDER_TRACKER_HOST || '127.0.0.1',
    port: Number(env.SEEDER_TRACKER_PORT || 8742),
    announce,
    announces: announce ? [announce] : [...PUBLIC_WEBTORRENT_TRACKERS],
    tlsKey: env.SEEDER_TRACKER_TLS_KEY || '',
    tlsCert: env.SEEDER_TRACKER_TLS_CERT || ''
  }
}

export function startTorrentAnchor(config) {
  const torrents = new Map()
  let tracker = null
  let announces = config.announces?.length ? [...config.announces] : [...PUBLIC_WEBTORRENT_TRACKERS]

  if (config.tracker) {
    const serverOpts = { http: false, udp: false, ws: true, stats: false }
    if (config.tlsKey && config.tlsCert) {
      serverOpts.http = createHttpsServer({
        key: readFileSync(config.tlsKey),
        cert: readFileSync(config.tlsCert)
      })
    } else {
      serverOpts.http = true
    }
    tracker = new Server(serverOpts)
    tracker.on('error', () => undefined)
    tracker.listen(config.port, config.host)
    if (!config.announce) {
      const scheme = config.tlsKey && config.tlsCert ? 'wss' : 'ws'
      announces = [`${scheme}://${config.host}:${config.port}`]
    }
  }

  const client = config.enabled
    ? new WebTorrent({ dht: false, lsd: false, utPex: false, natUpnp: false, natPmp: false })
    : null

  function seed(id, bytes) {
    if (!client) return
    const buf = Buffer.from(bytes)
    buf.name = 'lepseed.bin'
    client.seed(
      buf,
      {
        name: 'lepseed.bin',
        announceList: announces.map(item => [item]),
        announce: announces,
        pieceLength: PIECE,
        private: true
      },
      torrent => {
        torrents.set(id, { infoHash: torrent.infoHash, torrent })
      }
    )
  }

  function remove(id) {
    const row = torrents.get(id)
    if (!row) return
    row.torrent.destroy()
    torrents.delete(id)
  }

  function status() {
    return [...torrents.entries()].map(([id, row]) => ({
      id,
      infoHash: row.infoHash,
      peers: row.torrent.numPeers,
      seeding: Boolean(row.torrent.done)
    }))
  }

  function close() {
    client?.destroy()
    tracker?.close()
  }

  return { seed, remove, status, close, announce: () => announces[0] || '', announces: () => announces }
}
