export const TORRENT_FILE_NAME = 'lepseed.bin'
export const TORRENT_PIECE_LENGTH = 256 * 1024

export function encodeTorrentFragment(infoHash: string, tracker: string): string {
  const hash = infoHash.trim().toLowerCase()
  if (!/^[0-9a-f]{40}$/.test(hash)) throw new Error('Bad infohash.')
  const params = new URLSearchParams()
  if (tracker.trim()) params.set('tr', tracker.trim())
  const query = params.toString()
  return query ? `lepseed1.${hash}?${query}` : `lepseed1.${hash}`
}

export function decodeTorrentFragment(hash: string): { infoHash: string; tracker: string } | null {
  const value = hash.startsWith('#') ? hash.slice(1) : hash
  if (!value.startsWith('lepseed1.')) return null
  const rest = value.slice('lepseed1.'.length)
  const [infoHash, query = ''] = rest.split('?')
  if (!infoHash || !/^[0-9a-f]{40}$/.test(infoHash)) return null
  const tracker = new URLSearchParams(query).get('tr') || ''
  if (tracker && !tracker.startsWith('wss://') && !tracker.startsWith('ws://')) return null
  return { infoHash, tracker }
}

export function torrentSeedOptions(trackers: string[]) {
  return {
    name: TORRENT_FILE_NAME,
    announceList: trackers.map(tracker => [tracker]),
    pieceLength: TORRENT_PIECE_LENGTH,
    private: true
  }
}
