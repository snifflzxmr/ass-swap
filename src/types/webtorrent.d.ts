declare module 'webtorrent' {
  export default class WebTorrent {
    constructor(opts?: Record<string, unknown>)
    seed(input: unknown, opts: Record<string, unknown>, cb: (torrent: unknown) => void): void
    add(id: string, opts: Record<string, unknown>, cb: (torrent: unknown) => void): void
    destroy(cb?: () => void): void
  }
}
