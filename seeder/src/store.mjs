import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export function openStore(dir, { quotaBytes, maxFileBytes, maxExpiryMs }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })

  function metaPath(id) {
    return join(dir, `${id}.json`)
  }
  function blobPath(id) {
    return join(dir, `${id}.bin`)
  }

  function list() {
    const now = Date.now()
    const rows = []
    for (const name of readdirSync(dir)) {
      if (!/^[0-9a-f]{16}\.json$/.test(name)) continue
      const meta = JSON.parse(readFileSync(join(dir, name), 'utf8'))
      if (meta.expiresAt <= now) {
        remove(meta.id)
        continue
      }
      rows.push(meta)
    }
    return rows
  }

  function usage() {
    return list().reduce((sum, row) => sum + row.size, 0)
  }

  function put(id, bytes, expiresAt, seedSecret) {
    if (!/^[0-9a-f]{16}$/.test(id)) throw new Error('bad id')
    if (bytes.length > maxFileBytes) throw new Error('file too large')
    if (expiresAt > Date.now() + maxExpiryMs) throw new Error('expiry too long')
    if (usage() + bytes.length > quotaBytes) throw new Error('quota exceeded')
    writeFileSync(blobPath(id), bytes, { mode: 0o600 })
    const meta = { id, size: bytes.length, expiresAt, peers: 0, seedSecret: seedSecret || undefined }
    writeFileSync(metaPath(id), JSON.stringify(meta), { mode: 0o600 })
    return meta
  }

  function get(id) {
    const meta = JSON.parse(readFileSync(metaPath(id), 'utf8'))
    if (meta.expiresAt <= Date.now()) {
      remove(id)
      return null
    }
    return { meta, bytes: readFileSync(blobPath(id)) }
  }

  function remove(id) {
    rmSync(metaPath(id), { force: true })
    rmSync(blobPath(id), { force: true })
  }

  function sweep() {
    list()
  }

  return { list, put, get, remove, sweep, usage, dir }
}

export function ciphertextOnly(dir) {
  for (const name of readdirSync(dir)) {
    if (name.endsWith('.bin')) {
      const bytes = readFileSync(join(dir, name))
      if (bytes.subarray(0, 8).toString() !== 'LEPDROP1') return false
    }
  }
  return true
}

void statSync
