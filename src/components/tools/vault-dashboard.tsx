'use client'

import { useRef, useState } from 'react'
import { ToolkitFileButton } from '@/components/tools/toolkit-file-button'
import { ToolkitHow } from '@/components/tools/toolkit-how'
import { ToolkitNotice } from '@/components/tools/toolkit-notice'
import { decodeDropFragment, unwrapDropSecret } from '@/lib/tools/drop-crypto'
import { startDropSession, type DropHealth } from '@/lib/tools/drop-session'
import { checkLockerHealth, decryptLocker, encryptLocker, inspectLocker, type LockerInspect } from '@/lib/tools/locker'
import { DEFAULT_NOSTR_RELAYS, DEFAULT_STUN } from '@/lib/tools/nostr-signal'

type Row = LockerInspect & { name: string; unlock: string; blob: Uint8Array }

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

export function VaultDashboard() {
  const [rows, setRows] = useState<Row[]>([])
  const [passphrase, setPassphrase] = useState('')
  const [dropPass, setDropPass] = useState('')
  const [dropLink, setDropLink] = useState('')
  const [health, setHealth] = useState<DropHealth>(idle)
  const [error, setError] = useState('')
  const watch = useRef<ReturnType<typeof startDropSession> | null>(null)

  const onFiles = async (files: FileList | null) => {
    if (!files) return
    const next: Row[] = []
    for (const file of Array.from(files)) {
      const blob = new Uint8Array(await file.arrayBuffer())
      next.push({ name: file.name, blob, unlock: 'Locked', ...inspectLocker(blob) })
    }
    setRows(next)
  }

  const unlock = async (row: Row) => {
    setError('')
    try {
      const result = await checkLockerHealth(row.blob, passphrase)
      setRows(current => current.map(item => (item.name === row.name ? { ...item, ...result } : item)))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unlock failed.')
    }
  }

  const reencrypt = async (row: Row) => {
    setError('')
    try {
      const opened = await decryptLocker(passphrase, row.blob)
      const packed = await encryptLocker(passphrase, opened.meta, opened.bytes)
      const copy = new Uint8Array(packed.byteLength)
      copy.set(packed)
      const url = URL.createObjectURL(new Blob([copy], { type: 'application/octet-stream' }))
      const link = document.createElement('a')
      link.href = url
      link.download = row.name.replace(/\.leplock$/, '') + '.re.leplock'
      link.click()
      URL.revokeObjectURL(url)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Re-encrypt failed.')
    }
  }

  const watchDrop = async () => {
    setError('')
    watch.current?.close()
    try {
      const parsed = decodeDropFragment(dropLink.includes('#') ? dropLink.slice(dropLink.indexOf('#')) : `#${dropLink}`)
      if (!parsed) throw new Error('Paste a drop link.')
      const secret = await unwrapDropSecret(parsed.secret, dropPass)
      watch.current = startDropSession({
        sessionId: parsed.sessionId,
        secret,
        seedSecret: parsed.seedSecret,
        relays: DEFAULT_NOSTR_RELAYS,
        stun: DEFAULT_STUN,
        swarm: false,
        role: 'watch',
        onHealth: setHealth
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not watch that drop.')
    }
  }

  return (
    <div className="space-y-6">
      <ToolkitNotice>
        <p>Session only. Reloading the page clears this dashboard. Nothing is stored. Drop locker files to inspect headers. Unlock to run a full integrity check.</p>
        <p>Drop-link health listens for encrypted presence only. Needs seeding means no holder is online. Seeding means a holder, swarm peer, or Leprechaun seeder is announcing.</p>
      </ToolkitNotice>
      <ToolkitHow
        summary={
          <p>Drop locker files here to read their headers. Unlock runs a full integrity check in this tab. Reloading the page clears the list. Nothing is stored.</p>
        }
        details={
          <>
            <p>A locker file starts with LEPLOCK1. The header stores the Argon2id memory, time, and parallelism used to make the key. Header health does not need the passphrase.</p>
            <p>Unlock derives the key, checks every XChaCha20-Poly1305 chunk, and checks the final hash. Re-encrypt is offered when the stored parameters are weaker than the current locker.</p>
            <p>Watching a drop link listens for encrypted presence on Nostr relays. It does not download the file.</p>
          </>
        }
      />
      <section className="bg-modal space-y-3 rounded-2xl border p-4">
        <h2 className="text-txt-high-contrast font-semibold">Connection health</h2>
        <input value={dropLink} onChange={event => setDropLink(event.target.value)} placeholder="Drop link" spellCheck={false} className="bg-body w-full rounded-xl border p-3 font-mono text-sm outline-none" />
        <input type="password" autoComplete="off" spellCheck={false} value={dropPass} onChange={event => setDropPass(event.target.value)} placeholder="Drop passphrase, if the link uses one" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
        <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void watchDrop()}>
          Watch drop
        </button>
        <div className="grid gap-3 sm:grid-cols-2">
          <Health label="Seeding" value={health.seeding} />
          <Health label="Relays" value={String(health.relaysReachable)} />
          <Health label="Peer" value={health.peerConnected ? 'Connected' : 'Not connected'} />
          <Health label="NAT" value={health.nat} />
          <Health label="Seeders" value={String(health.seeders)} />
          <Health label="Peers" value={String(health.peers)} />
          <Health label="Leprechaun seeder" value={health.communitySeeder ? 'Holding' : 'Not holding'} />
        </div>
      </section>
      <ToolkitFileButton label="Choose files" multiple accept=".leplock" onFiles={files => void onFiles(files)} />
      <input type="password" autoComplete="off" spellCheck={false} value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Passphrase for unlock" className="bg-body w-full rounded-xl border p-3 text-base outline-none" />
      {error ? <p role="alert" className="text-lucian text-sm">{error}</p> : null}
      <div className="grid gap-3">
        {rows.map(row => (
          <article key={row.name} className="bg-modal rounded-2xl border p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-txt-high-contrast font-semibold">{row.name}</h2>
              <span className="rounded-full border px-3 py-1 text-xs">{row.unlock}</span>
            </div>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div>Format {row.format} v{row.version}</div>
              <div>{row.cipher}</div>
              <div>
                {row.kdf} m={row.memoryKiB} t={row.time} p={row.parallel}
              </div>
              <div>Protection: {row.protection}</div>
              <div>Encrypted size: {row.size} bytes</div>
              <div>Chunks: {row.chunks}</div>
              <div>Header: {row.headerOk ? 'intact' : 'bad'}</div>
              <div>Structure: {row.structure}</div>
            </dl>
            {row.reencrypt ? <p className="mt-2 text-sm">Re-encrypt recommended. Parameters or format are weaker than the current locker.</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void unlock(row)}>
                Unlock and verify
              </button>
              {row.reencrypt ? (
                <button type="button" className="bg-green-default rounded-full px-4 py-2 text-sm font-semibold text-black" onClick={() => void reencrypt(row)}>
                  Re-encrypt
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>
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
