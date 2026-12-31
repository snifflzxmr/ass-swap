import { copyFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
copyFileSync(join(root, 'node_modules/webtorrent/dist/webtorrent.min.js'), join(root, 'public/webtorrent.min.js'))
