#!/usr/bin/env node
// monero-ts loads /monero.worker.js from the site origin. Copy the published
// worker next to the other public assets so `next dev` and `next build` both
// serve the same file the installed package shipped.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'node_modules/monero-ts/dist')
const worker = join(dist, 'monero.worker.js')
const license = join(dist, 'monero.worker.js.LICENSE.txt')

if (!existsSync(worker)) {
  throw new Error('monero-ts worker is missing. Run npm install.')
}

mkdirSync(join(root, 'public'), { recursive: true })
copyFileSync(worker, join(root, 'public/monero.worker.js'))
if (existsSync(license)) copyFileSync(license, join(root, 'public/monero.worker.js.LICENSE.txt'))
