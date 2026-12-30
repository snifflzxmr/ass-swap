import { connect as tlsConnect } from 'node:tls'
import { SocksClient } from 'socks'
import WebSocket from 'ws'

export const DROP_KIND = 25051
export const DEFAULT_RELAYS = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://offchain.pub']
export const DEFAULT_STUN = ['stun:stun.cloudflare.com:3478', 'stun:stun.nextcloud.com:3478']

async function socksSocket(url, socks) {
  const target = new URL(url)
  const port = Number(target.port || (target.protocol === 'wss:' ? 443 : 80))
  const [host, socksPort] = socks.split(':')
  const info = await SocksClient.createConnection({
    proxy: { host, port: Number(socksPort || 9050), type: 5 },
    command: 'connect',
    destination: { host: target.hostname, port }
  })
  if (target.protocol === 'wss:') {
    return tlsConnect({ socket: info.socket, servername: target.hostname })
  }
  return info.socket
}

export function openRelays(urls, sessionId, onEvent, socks) {
  const sockets = []
  const sub = `drop-${sessionId}`
  for (const url of urls) {
    const bind = socket => {
      sockets.push(socket)
      socket.on('open', () => {
        socket.send(JSON.stringify(['REQ', sub, { kinds: [DROP_KIND], '#d': [sessionId] }]))
      })
      socket.on('message', message => {
        try {
          const data = JSON.parse(String(message))
          if (!Array.isArray(data) || data[0] !== 'EVENT' || data[1] !== sub) return
          const event = data[2]
          if (event?.kind === DROP_KIND) onEvent(event)
        } catch {
          // Ignore a malformed relay frame.
        }
      })
    }
    if (!socks) {
      try {
        bind(new WebSocket(url))
      } catch {
        // A blocked relay is skipped.
      }
      continue
    }
    void socksSocket(url, socks)
      .then(raw => bind(new WebSocket(url, { createConnection: () => raw })))
      .catch(() => undefined)
  }
  return {
    publish(event) {
      const frame = JSON.stringify(['EVENT', event])
      for (const socket of sockets) {
        if (socket.readyState === WebSocket.OPEN) socket.send(frame)
      }
    },
    close() {
      for (const socket of sockets) socket.close()
    }
  }
}
