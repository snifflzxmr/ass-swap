import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { unlinkSync } from 'node:fs'

const dbPath = `/tmp/bazaar-chat-retired-${process.pid}.sqlite`

test('Bazaar members chat is gone and chat APIs stay closed', { concurrency: false }, async () => {
  const previousDatabase = process.env.DATABASE_URL
  const previousPostgres = process.env.POSTGRES_URL
  const previousPath = process.env.BAZAAR_DB_PATH
  delete process.env.DATABASE_URL
  delete process.env.POSTGRES_URL
  process.env.BAZAAR_DB_PATH = dbPath
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      unlinkSync(`${dbPath}${suffix}`)
    } catch {
      // Fresh file.
    }
  }
  try {
    const db = await import('../src/lib/bazaar/db.ts')
    const route = await import('../src/app/api/bazaar/[...path]/route.ts')
    await db.bazaarStore()
    const tables = await db.sqlAll<{ name: string }>("select name from sqlite_master where type = 'table'")
    assert.equal(tables.some(row => row.name === 'bazaar_chat_messages'), false)
    assert.equal(tables.some(row => row.name === 'direct_messages'), true)
    assert.equal(tables.some(row => row.name === 'messages'), true)

    const unsigned = await route.GET(new Request('http://127.0.0.1/api/bazaar/chat'), {
      params: Promise.resolve({ path: ['chat'] })
    })
    assert.equal(unsigned.status, 404)

    const header = readFileSync(new URL('../src/components/header/header.tsx', import.meta.url), 'utf8')
    const shell = readFileSync(new URL('../src/components/bazaar/shell.tsx', import.meta.url), 'utf8')
    const menu = readFileSync(new URL('../src/components/global-menu/global-menu.tsx', import.meta.url), 'utf8')
    assert.match(header, /href=\{socialHref\}/)
    assert.equal(shell.includes('/bazaar/chat'), false)
    assert.equal(shell.includes('Leprechaun Social'), false)
    assert.match(menu, /hrefFor\('\/social'\)/)
  } finally {
    if (previousDatabase === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previousDatabase
    if (previousPostgres === undefined) delete process.env.POSTGRES_URL
    else process.env.POSTGRES_URL = previousPostgres
    if (previousPath === undefined) delete process.env.BAZAAR_DB_PATH
    else process.env.BAZAAR_DB_PATH = previousPath
  }
})
