import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('expanding a private swap in history does not assume aggregator legs', () => {
  const history = read('src/components/header/transaction-history-dialog.tsx')
  assert.match(history, /Array\.isArray\(details\?\.legs\)/)
  assert.match(history, /details\.legs\.length > 0/)
})

test('private history polling stays on the private status route', () => {
  const sync = read('src/hooks/use-sync-transactions.ts')
  assert.match(sync, /isPrivateProvider\(tx\.provider\)/)
  assert.match(sync, /\/api\/private\/status/)
  assert.match(sync, /if \(!tx\.providerSwapId\) return null/)
})
