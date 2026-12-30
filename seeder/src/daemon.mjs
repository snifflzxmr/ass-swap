import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { openStore } from './store.mjs'

const dataDir = process.env.SEEDER_DATA_DIR || join(homedir(), 'leprechaun-seeder', 'data')
const quotaBytes = Number(process.env.SEEDER_QUOTA_BYTES || 2 * 1024 * 1024 * 1024)
const maxFileBytes = Number(process.env.SEEDER_MAX_FILE_BYTES || 100 * 1024 * 1024)
const maxExpiryMs = Number(process.env.SEEDER_MAX_EXPIRY_MS || 7 * 24 * 60 * 60 * 1000)
const statusPort = Number(process.env.SEEDER_STATUS_PORT || 8741)

const store = openStore(dataDir, { quotaBytes, maxFileBytes, maxExpiryMs })
let held = 0
let served = 0

setInterval(() => {
  store.sweep()
  held = store.list().length
  console.log(`shares=${held} served=${served} bytes=${store.usage()}`)
}, 60_000).unref()

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  if (req.method === 'GET' && url.pathname === '/shares') {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(store.list().map(({ id, size, expiresAt, peers }) => ({ id, size, expiresAt, peers }))))
    return
  }
  if (req.method === 'DELETE' && url.pathname.startsWith('/shares/')) {
    const id = url.pathname.slice('/shares/'.length)
    store.remove(id)
    res.end('removed')
    return
  }
  if (req.method === 'POST' && url.pathname === '/shares') {
    const chunks = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks)
        const id = req.headers['x-share-id']
        const expiresAt = Number(req.headers['x-expires-at'] || Date.now() + 24 * 60 * 60 * 1000)
        const meta = store.put(String(id), body, expiresAt)
        held = store.list().length
        served += 1
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ id: meta.id, size: meta.size, expiresAt: meta.expiresAt }))
      } catch {
        res.statusCode = 400
        res.end('rejected')
      }
    })
    return
  }
  if (req.method === 'GET' && url.pathname.startsWith('/shares/')) {
    const row = store.get(url.pathname.slice('/shares/'.length))
    if (!row) {
      res.statusCode = 404
      res.end('missing')
      return
    }
    served += 1
    res.end(row.bytes)
    return
  }
  res.statusCode = 404
  res.end('no')
})

server.listen(statusPort, '127.0.0.1', () => {
  console.log(`status=127.0.0.1:${statusPort}`)
})
