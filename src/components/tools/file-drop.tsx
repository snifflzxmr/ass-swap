'use client'

import { useEffect, useRef, useState } from 'react'
import { ToolkitFileButton } from '@/components/tools/toolkit-file-button'
import { ToolkitHow } from '@/components/tools/toolkit-how'
import { ToolkitNotice } from '@/components/tools/toolkit-notice'
import { decodeDropFragment, encodeDropFragment, newDropSecret, unwrapDropSecret, wrapDropSecret } from '@/lib/tools/drop-crypto'
import { archiveFromFile, newSessionId, packDropArchive, startDropSession, unpackDropArchive, type DropHealth } from '@/lib/tools/drop-session'
import { DEFAULT_NOSTR_RELAYS, DEFAULT_STUN } from '@/lib/tools/nostr-signal'
import { decodeSeedCapability, encodeSeedCapability, newSeedSecret } from '@/lib/tools/seed-capability'
import { configuredSeederInbox, resolveSeederInbox } from '@/lib/tools/seeder-inbox'

function parseList(value: string): string[] {
  return value
    .split(/[\s,]+/)
    .map(item => item.trim())
    .filter(Boolean)
}

function download(name: string, bytes: Uint8Array, type: string) {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const url = URL.createObjectURL(new Blob([copy], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

const idle: DropHealth = {
  relaysReachable: 0,
  peerConnected: false,
  nat: 'waiting',
  throughputBps: 0,
  chunksVerified: 0,
  seeders: 0,
  peers: 0,
  communitySeeder: false,
  seeding: 'Idle'
}

export function FileDrop() {
  const [file, setFile] = useState<File | null>(null)
  const [archiveFile, setArchiveFile] = useState<File | null>(null)
  const [passphrase, setPassphrase] = useState('')
  const [swarm, setSwarm] = useState(false)
  const [relays, setRelays] = useState(DEFAULT_NOSTR_RELAYS.join('\n'))
  const [stun, setStun] = useState(DEFAULT_STUN.join('\n'))
  const [link, setLink] = useState('')
  const [health, setHealth] = useState<DropHealth>(idle)
  const [detail, setDetail] = useState('')
  const [allowSeeder, setAllowSeeder] = useState(false)
  const [seedCap, setSeedCap] = useState('')
  const [seederInvite, setSeederInvite] = useState('')
  const session = useRef<ReturnType<typeof startDropSession> | null>(null)

  useEffect(() => {
    const parsed = decodeDropFragment(window.location.hash)
    if (!parsed) return
    setLink(window.location.href)
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    setDetail('Share link loaded. The key was removed from the address bar.')
    return () => session.current?.close()
  }, [])

  const begin = async (mode: 'send' | 'receive' | 'reseed' | 'seed-others') => {
    try {
      session.current?.close()
      let secret = newDropSecret()
      let seedSecret: Uint8Array | undefined
      let sessionId = newSessionId()
      let archive = undefined as Awaited<ReturnType<typeof archiveFromFile>> | undefined
      if (mode === 'send') {
        if (!file) {
          setDetail('Choose a file.')
          return
        }
        if (passphrase) setDetail('Deriving the drop key. The page stays usable.')
        const wrapped = await wrapDropSecret(secret, passphrase)
        if (allowSeeder) seedSecret = newSeedSecret()
        const share = `${window.location.origin}${window.location.pathname}#${encodeDropFragment(sessionId, wrapped, seedSecret)}`
        setLink(share)
        archive = await archiveFromFile(file, secret)
        download(`${file.name}.lepdrop`, packDropArchive(archive), 'application/octet-stream')
        if (allowSeeder && seedSecret) {
          const capability = encodeSeedCapability(sessionId, seedSecret)
          setSeedCap(capability)
          setDetail('Encrypted copy is ready. The seeder gets the seed capability, not the decryption key. A Leprechaun seeder holds ciphertext until expiry.')
        }
      } else if (mode === 'seed-others') {
        const capability = decodeSeedCapability(seederInvite)
        if (!capability || !archiveFile) {
          setDetail('Paste a seed capability and choose the .lepdrop archive.')
          return
        }
        sessionId = capability.sessionId
        seedSecret = capability.seedSecret
        archive = unpackDropArchive(new Uint8Array(await archiveFile.arrayBuffer()))
        secret = new Uint8Array()
      } else {
        const parsed = decodeDropFragment(link.includes('#') ? link.slice(link.indexOf('#')) : `#${link}`)
        if (!parsed) {
          setDetail('Paste a drop link.')
          return
        }
        sessionId = parsed.sessionId
        if (passphrase) setDetail('Deriving the drop key. The page stays usable.')
        secret = await unwrapDropSecret(parsed.secret, passphrase)
        seedSecret = parsed.seedSecret
        if (mode === 'reseed') {
          if (!archiveFile) {
            setDetail('Choose the .lepdrop archive to reseed.')
            return
          }
          archive = unpackDropArchive(new Uint8Array(await archiveFile.arrayBuffer()))
        }
      }
      setDetail(mode === 'receive' ? 'Looking for a seeder. The download starts only while a holder is online.' : 'Seeding. Keep this page open.')
      session.current = startDropSession({
        sessionId,
        secret: secret.length ? secret : undefined,
        seedSecret,
        relays: parseList(relays),
        stun: parseList(stun),
        swarm,
        community: allowSeeder,
        role: mode === 'receive' ? 'receive' : 'seed',
        archive,
        onHealth: setHealth,
        onComplete: received => {
          download(received.name, received.bytes, received.type)
          setDetail(swarm ? 'Complete. This browser can keep seeding because swarm mode is on.' : 'Complete. Default sessions burn after one receiver.')
        }
      })
      const inbox = resolveSeederInbox(seederInvite)
      if (mode === 'send' && allowSeeder && inbox && archive && seedSecret) {
        startDropSession({
          sessionId: inbox.sessionId,
          seedSecret: inbox.inboxSecret,
          relays: parseList(relays),
          stun: parseList(stun),
          swarm: false,
          role: 'upload',
          archive,
          capability: encodeSeedCapability(sessionId, seedSecret),
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
          onHealth: () => undefined
        })
        setDetail('Uploading the encrypted copy to the Leprechaun seeder. Keep this page open until the seeder is holding it.')
      }
    } catch (caught) {
      setDetail(caught instanceof Error ? caught.message : 'The drop failed.')
    }
  }

  return (
    <div className="space-y-6">
      <ToolkitNotice>
        <p>Peer-to-peer. This site stores nothing. Relays see encrypted signaling only. WebRTC reveals each peer’s IP to the other peer. Tor Browser disables WebRTC. STUN learns a public IP and never the file. There is no TURN server.</p>
        <p>Illegal content is prohibited. Default is one receiver, then the sender session ends. Swarm mode is off unless you turn it on.</p>
        <p>Allowing a Leprechaun seeder means an encrypted copy is held on that seeder until expiry. The seeder never gets the decryption key. Default is off.</p>
      </ToolkitNotice>
      <ToolkitHow
        summary={
          <p>The sender encrypts the file in the browser and shares a link. The decryption key sits in the part of the link after #, which browsers do not send to this site. A holder has to stay online, or reopen the .lepdrop archive, before a receiver can download.</p>
        }
        details={
          <>
            <p>The file is split into chunks and sealed with XChaCha20-Poly1305 under a random 32-byte secret. An optional extra passphrase wraps that secret with Argon2id. The secret, or the wrapped secret, is placed in the URL fragment.</p>
            <p>Browsers find each other through public Nostr relays. Signaling messages are encrypted to the drop secret. The file itself moves over a WebRTC data channel. After the channel opens, the peers do a hybrid key exchange with ML-KEM-768 and X25519 before transfer starts. That handshake does not use ML-DSA signatures.</p>
            <p>This site stores nothing. Relays see encrypted signaling. WebRTC shows each peer’s IP address to the other peer. STUN learns a public IP and never the file. There is no TURN server. An optional Leprechaun seeder can hold ciphertext until expiry. It gets a seed capability, not the decryption key. When this deployment has a seeder inbox configured, allowing the seeder does not require pasting an invite. The seeder still receives ciphertext only.</p>
          </>
        }
      />
      <div className="bg-modal grid gap-3 rounded-2xl border p-4 sm:grid-cols-2">
        <Health label="Seeding" value={health.seeding} />
        <Health label="Relays" value={String(health.relaysReachable)} />
        <Health label="Peer" value={health.peerConnected ? 'Connected' : 'Not connected'} />
        <Health label="NAT" value={health.nat} />
        <Health label="Throughput" value={`${health.throughputBps} B/s`} />
        <Health label="Chunks verified" value={String(health.chunksVerified)} />
        <Health label="Seeders" value={String(health.seeders)} />
        <Health label="Peers" value={String(health.peers)} />
        <Health label="Leprechaun seeder" value={health.communitySeeder ? 'Holding' : 'Not holding'} />
      </div>
      <div className="bg-modal space-y-3 rounded-2xl border p-4">
        <ToolkitFileButton label="Choose file" onFiles={files => setFile(files?.[0] ?? null)} />
        {file && file.size > 100 * 1024 * 1024 ? <p className="text-sm">Large file: both pages must stay open.</p> : null}
        <input type="password" autoComplete="off" spellCheck={false} value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Optional extra passphrase" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={swarm} onChange={event => setSwarm(event.target.checked)} />
          Allow swarm seeding after download (off by default)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={allowSeeder} onChange={event => setAllowSeeder(event.target.checked)} />
          Allow Leprechaun seeder to keep this available (off by default)
        </label>
        {seedCap ? <p className="break-all font-mono text-xs">Seed capability: {seedCap}</p> : null}
        <input value={seederInvite} onChange={event => setSeederInvite(event.target.value)} placeholder={configuredSeederInbox() ? 'Seed capability to seed for others' : 'Seeder inbox invite, or a seed capability to seed for others'} spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-xs outline-none" />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="bg-green-default rounded-full px-4 py-2 text-sm font-semibold text-black" onClick={() => void begin('send')}>
            Create drop
          </button>
          <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void begin('receive')}>
            Receive
          </button>
          <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void begin('reseed')}>
            Reseed
          </button>
          <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void begin('seed-others')}>
            Seed for others
          </button>
        </div>
        <ToolkitFileButton label="Choose file" accept=".lepdrop" onFiles={files => setArchiveFile(files?.[0] ?? null)} />
        <input value={link} onChange={event => setLink(event.target.value)} placeholder="Drop link" spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-sm outline-none" />
      </div>
      <label className="block text-sm">
        Nostr relays
        <textarea value={relays} onChange={event => setRelays(event.target.value)} className="bg-body mt-1 min-h-20 w-full rounded-xl border p-3 font-mono text-xs outline-none" />
      </label>
      <label className="block text-sm">
        STUN servers
        <textarea value={stun} onChange={event => setStun(event.target.value)} className="bg-body mt-1 min-h-16 w-full rounded-xl border p-3 font-mono text-xs outline-none" />
      </label>
      <p role="status" className="text-sm">
        {detail}
      </p>
    </div>
  )
}

function Health({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-txt-label-small text-xs">{label}</p>
      <p className="text-txt-high-contrast text-sm font-medium">{value}</p>
    </div>
  )
}
