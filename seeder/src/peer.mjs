import { createRequire } from 'node:module'
import { decryptSignal, encryptSignal, hex, presenceKey, random, signNostrEvent } from './crypto.mjs'
import { DROP_KIND, openRelays } from './nostr.mjs'
import { cipherFromJson, decapsulateHybrid, generateHybridKem, pubToJson } from './pq.mjs'

const { PeerConnection } = createRequire(import.meta.url)('node-datachannel')

export function startSeedPeer({ sessionId, secret, relays, stun, socks, community, archive, role, onArchive, onStore, onForget, onServe }) {
  const presence = presenceKey(secret)
  const selfId = hex(random(8))
  const links = new Map()
  let held = archive
  const relay = openRelays(relays, sessionId, onEvent, socks)

  function publish(payload) {
    relay.publish(signNostrEvent(presence.secret, presence.pubkey, DROP_KIND, [['d', sessionId]], encryptSignal(secret, { ...payload, from: selfId })))
  }

  function sendChunks(channel) {
    if (!held) return
    channel.sendMessage(JSON.stringify({ type: 'meta', count: held.chunks.length }))
    held.chunks.forEach((packet, index) => {
      const framed = Buffer.alloc(4 + packet.length)
      framed.writeUInt32BE(index, 0)
      Buffer.from(packet).copy(framed, 4)
      channel.sendMessageBinary(framed)
    })
    onServe?.()
  }

  function attach(channel, remote) {
    const chunks = []
    let expect = 0
    let capability
    let expiresAt
    let storeHold = false
    let infoHash = ''
    const kem = generateHybridKem()
    let session = null
    channel.onOpen(() => {
      channel.sendMessage(JSON.stringify({ type: 'pq-hello', pub: pubToJson(kem.publicKey) }))
    })
    channel.onMessage(data => {
      if (typeof data === 'string') {
        try {
          const control = JSON.parse(data)
          if (control.type === 'pq-hello' && control.pub) return
          if (control.type === 'pq-reply' && control.cipher && !session) {
            session = decapsulateHybrid(kem.secretKey, kem.publicKey, cipherFromJson(control.cipher))
            if (role === 'seed' && held) sendChunks(channel)
            return
          }
          if (!session) return
          if (control.type === 'ready' && held) sendChunks(channel)
          if (control.type === 'hold') {
            expect = control.count || 0
            capability = control.capability
            expiresAt = control.expiresAt
            storeHold = Boolean(control.store || control.torrent)
            infoHash = typeof control.infoHash === 'string' ? control.infoHash : ''
          }
          if (control.type === 'forget' && role === 'hold') onForget?.(control.capability)
          if (control.type === 'want' && held?.chunks[control.index]) {
            const packet = held.chunks[control.index]
            const framed = Buffer.alloc(4 + packet.length)
            framed.writeUInt32BE(control.index, 0)
            Buffer.from(packet).copy(framed, 4)
            channel.sendMessageBinary(framed)
          }
        } catch {
          // Ignore a malformed control frame.
        }
        return
      }
      const framed = Buffer.from(data)
      if (framed.length < 5) return
      const index = framed.readUInt32BE(0)
      chunks[index] = new Uint8Array(framed.subarray(4))
      if (role === 'hold' && expect > 0 && chunks.filter(Boolean).length === expect) {
        if (storeHold) {
          const bytes = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)))
          onStore?.(bytes, capability, infoHash)
          return
        }
        held = {
          chunks,
          meta: { name: 'held.lepdrop', type: 'application/octet-stream', size: chunks.reduce((sum, chunk) => sum + chunk.length, 0) },
          hash: ''
        }
        onArchive?.(held, capability, expiresAt)
      }
    })
    void remote
  }

  function ensure(remote) {
    if (links.has(remote)) return links.get(remote)
    const pc = new PeerConnection(`seed-${remote}`, {
      iceServers: stun.map(urls => urls.replace(/^stun:/, ''))
    })
    const link = { pc, remote, channel: null }
    links.set(remote, link)
    pc.onLocalDescription((sdp, type) => {
      publish({ type, to: remote, sdp: { type, sdp } })
    })
    pc.onLocalCandidate((candidate, mid) => {
      publish({ type: 'ice', to: remote, candidate: { candidate, sdpMid: mid } })
    })
    pc.onDataChannel(channel => {
      link.channel = channel
      attach(channel, remote)
    })
    return link
  }

  function onEvent(event) {
    let payload
    try {
      payload = decryptSignal(secret, event.content)
    } catch {
      return
    }
    if (payload.from === selfId) return
    if (payload.to && payload.to !== selfId) return
    if (payload.type === 'offer' && payload.sdp?.sdp && payload.from) {
      const link = ensure(payload.from)
      link.pc.setRemoteDescription(payload.sdp.sdp, payload.sdp.type || 'offer')
    }
    if (payload.type === 'ice' && payload.candidate?.candidate && payload.from) {
      const link = links.get(payload.from) || ensure(payload.from)
      link.pc.addRemoteCandidate(payload.candidate.candidate, payload.candidate.sdpMid || '0')
    }
  }

  const beat = setInterval(() => {
    publish({ type: 'presence', role: 'seed', community: Boolean(community) })
  }, 4000)
  publish({ type: 'presence', role: 'seed', community: Boolean(community) })

  return {
    setArchive(next) {
      held = next
    },
    close() {
      clearInterval(beat)
      relay.close()
      for (const link of links.values()) link.pc.close()
    }
  }
}
