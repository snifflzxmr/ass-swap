import { RTCPeerConnection } from 'werift'
import { decryptSignal, encryptSignal, hex, presenceKey, random, signNostrEvent } from './crypto.mjs'
import { DROP_KIND, openRelays } from './nostr.mjs'

export function startSeedPeer({ sessionId, secret, relays, stun, socks, community, archive, role, onArchive, onServe }) {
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
    channel.send(JSON.stringify({ type: 'meta', count: held.chunks.length }))
    held.chunks.forEach((packet, index) => {
      const framed = Buffer.alloc(4 + packet.length)
      framed.writeUInt32BE(index, 0)
      Buffer.from(packet).copy(framed, 4)
      channel.send(framed)
    })
    onServe?.()
  }

  function attach(channel, remote) {
    const chunks = []
    let expect = 0
    let capability
    let expiresAt
    channel.onopen = () => {
      if (role === 'seed' && held) sendChunks(channel)
    }
    channel.onmessage = message => {
      const data = message.data
      if (typeof data === 'string') {
        try {
          const control = JSON.parse(data)
          if (control.type === 'ready' && held) sendChunks(channel)
          if (control.type === 'hold') {
            expect = control.count || 0
            capability = control.capability
            expiresAt = control.expiresAt
          }
          if (control.type === 'want' && held?.chunks[control.index]) {
            const packet = held.chunks[control.index]
            const framed = Buffer.alloc(4 + packet.length)
            framed.writeUInt32BE(control.index, 0)
            Buffer.from(packet).copy(framed, 4)
            channel.send(framed)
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
      if (role === 'hold' && expect > 1 && chunks.filter(Boolean).length === expect) {
        held = { chunks, meta: { name: 'held.lepdrop', type: 'application/octet-stream', size: chunks.reduce((sum, chunk) => sum + chunk.length, 0) }, hash: '' }
        onArchive?.(held, capability, expiresAt)
      }
    }
    void remote
  }

  function ensure(remote, offerer) {
    if (links.has(remote)) return links.get(remote)
    const pc = new RTCPeerConnection({ iceServers: stun.map(urls => ({ urls })) })
    const link = { pc, remote }
    links.set(remote, link)
    pc.onicecandidate = event => {
      if (event.candidate) publish({ type: 'ice', to: remote, candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate })
    }
    pc.ondatachannel = event => attach(event.channel, remote)
    if (offerer) {
      const channel = pc.createDataChannel('drop', { ordered: true })
      attach(channel, remote)
    }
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
    if (payload.type === 'offer' && payload.sdp && payload.from) {
      const link = ensure(payload.from, false)
      if (!link.pc.remoteDescription) {
        void link.pc.setRemoteDescription(payload.sdp).then(async () => {
          const answer = await link.pc.createAnswer()
          await link.pc.setLocalDescription(answer)
          publish({ type: 'answer', to: payload.from, sdp: { type: answer.type, sdp: answer.sdp } })
        })
      }
    }
    if (payload.type === 'answer' && payload.sdp && payload.from) {
      const link = links.get(payload.from)
      if (link) void link.pc.setRemoteDescription(payload.sdp)
    }
    if (payload.type === 'ice' && payload.candidate && payload.from) {
      const link = links.get(payload.from)
      if (link) void link.pc.addIceCandidate(payload.candidate)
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
      for (const link of links.values()) void link.pc.close()
    }
  }
}
