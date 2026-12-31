import { TORRENT_FILE_NAME, torrentSeedOptions } from '@/lib/tools/torrent-vault'

export type TorrentHealth = {
  infoHash: string
  peers: number
  progress: number
  seeding: boolean
}

type Client = {
  seed: (input: File, opts: Record<string, unknown>, cb: (torrent: TorrentHandle) => void) => void
  add: (id: string, opts: Record<string, unknown>, cb: (torrent: TorrentHandle) => void) => void
  destroy: (cb?: () => void) => void
}

type TorrentHandle = {
  infoHash: string
  numPeers: number
  progress: number
  done: boolean
  files: { arrayBuffer: () => Promise<ArrayBuffer> }[]
  on: (event: string, cb: () => void) => void
}

let clientPromise: Promise<Client> | null = null
let active: TorrentHandle | null = null

async function client(): Promise<Client> {
  if (!clientPromise) {
    clientPromise = new Promise<Client>((resolve, reject) => {
      const start = () => {
        const WebTorrent = (window as unknown as { LeprechaunWebTorrent?: new (opts: Record<string, unknown>) => Client }).LeprechaunWebTorrent
        if (!WebTorrent) {
          reject(new Error('WebTorrent failed to load.'))
          return
        }
        resolve(new WebTorrent({ dht: false, lsd: false, utPex: false }))
      }
      if ((window as unknown as { LeprechaunWebTorrent?: unknown }).LeprechaunWebTorrent) {
        start()
        return
      }
      const script = document.createElement('script')
      script.type = 'module'
      script.src = '/webtorrent-boot.js'
      script.onerror = () => reject(new Error('WebTorrent failed to load.'))
      document.head.appendChild(script)
      const started = Date.now()
      const timer = window.setInterval(() => {
        if ((window as unknown as { LeprechaunWebTorrent?: unknown }).LeprechaunWebTorrent) {
          window.clearInterval(timer)
          start()
        } else if (Date.now() - started > 15000) {
          window.clearInterval(timer)
          reject(new Error('WebTorrent failed to load.'))
        }
      }, 50)
    })
  }
  return clientPromise
}

function healthOf(torrent: TorrentHandle): TorrentHealth {
  return {
    infoHash: torrent.infoHash,
    peers: torrent.numPeers,
    progress: torrent.progress,
    seeding: torrent.done
  }
}

export async function seedCiphertext(bytes: Uint8Array, tracker: string, onHealth: (health: TorrentHealth) => void): Promise<TorrentHealth> {
  const wt = await client()
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const file = new File([copy], TORRENT_FILE_NAME, { type: 'application/octet-stream' })
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('The browser could not start seeding.')), 20000)
    wt.seed(file, { ...torrentSeedOptions(tracker), announce: tracker ? [tracker] : [] }, torrent => {
      window.clearTimeout(timer)
      active = torrent
      const push = () => onHealth(healthOf(torrent))
      torrent.on('wire', push)
      push()
      resolve(healthOf(torrent))
    })
  })
}

export async function fetchCiphertext(infoHash: string, tracker: string, onHealth: (health: TorrentHealth) => void): Promise<Uint8Array> {
  const wt = await client()
  const magnet = tracker
    ? `magnet:?xt=urn:btih:${infoHash}&tr=${encodeURIComponent(tracker)}`
    : `magnet:?xt=urn:btih:${infoHash}`
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('No seed answered for that restore link.')), 45000)
    wt.add(magnet, { announce: tracker ? [tracker] : [] }, torrent => {
      active = torrent
      const push = () => onHealth(healthOf(torrent))
      torrent.on('wire', push)
      torrent.on('download', push)
      torrent.on('done', () => {
        window.clearTimeout(timer)
        const file = torrent.files[0]
        if (!file) {
          reject(new Error('The swarm returned no file.'))
          return
        }
        void file.arrayBuffer().then(buffer => resolve(new Uint8Array(buffer)), reject)
      })
      push()
    })
  })
}

export function readTorrentHealth(): TorrentHealth | null {
  return active ? healthOf(active) : null
}

export async function stopTorrentClient() {
  if (!clientPromise) return
  const wt = await clientPromise
  clientPromise = null
  active = null
  await new Promise<void>(resolve => wt.destroy(() => resolve()))
}
