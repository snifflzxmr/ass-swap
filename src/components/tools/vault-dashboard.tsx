'use client'

import { useState } from 'react'
import { ToolkitNotice } from '@/components/tools/toolkit-notice'
import { checkLockerHealth, decryptLocker, encryptLocker, inspectLocker, type LockerInspect } from '@/lib/tools/locker'

type Row = LockerInspect & { name: string; unlock: string; blob: Uint8Array }

export function VaultDashboard() {
  const [rows, setRows] = useState<Row[]>([])
  const [passphrase, setPassphrase] = useState('')
  const [error, setError] = useState('')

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
    const result = await checkLockerHealth(row.blob, passphrase)
    setRows(current => current.map(item => (item.name === row.name ? { ...item, ...result } : item)))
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

  return (
    <div className="space-y-6">
      <ToolkitNotice>
        <p>Session only. Reloading the page clears this dashboard. Nothing is stored. Drop locker files to inspect headers. Unlock to run a full integrity check.</p>
      </ToolkitNotice>
      <input type="file" multiple accept=".leplock" onChange={event => void onFiles(event.target.files)} />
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
