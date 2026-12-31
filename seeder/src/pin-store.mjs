import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function openPinStore(dir, { quotaBytes, maxFileBytes }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })

  function metaPath(id) {
    return join(dir, `${id}.json`)
  }
  function blobPath(id) {
    return join(dir, `${id}.bin`)
  }

  function list() {
    const rows = []
    for (const name of readdirSync(dir)) {
      if (!/^[0-9a-f]{16}\.json$/.test(name)) continue
      rows.push(JSON.parse(readFileSync(join(dir, name), 'utf8')))
    }
    return rows
  }

  function usage() {
    return list().reduce((sum, row) => sum + row.size, 0)
  }

  function put(id, bytes, digest, seedSecret) {
    if (!/^[0-9a-f]{16}$/.test(id)) throw new Error('bad id')
    if (bytes.length > maxFileBytes) throw new Error('file too large')
    const existing = list().find(row => row.id === id)
    const nextUsage = usage() - (existing?.size || 0) + bytes.length
    if (nextUsage > quotaBytes) throw new Error('quota exceeded')
    writeFileSync(blobPath(id), bytes, { mode: 0o600 })
    const meta = { id, size: bytes.length, digest, seedSecret }
    writeFileSync(metaPath(id), JSON.stringify(meta), { mode: 0o600 })
    return meta
  }

  function get(id) {
    try {
      const meta = JSON.parse(readFileSync(metaPath(id), 'utf8'))
      return { meta, bytes: readFileSync(blobPath(id)) }
    } catch {
      return null
    }
  }

  function remove(id) {
    rmSync(metaPath(id), { force: true })
    rmSync(blobPath(id), { force: true })
  }

  return { list, put, get, remove, usage }
}
