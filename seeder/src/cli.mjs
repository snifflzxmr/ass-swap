#!/usr/bin/env node
const base = process.env.SEEDER_STATUS_URL || 'http://127.0.0.1:8741'

async function main() {
  const [cmd, id] = process.argv.slice(2)
  if (cmd === 'status') {
    const res = await fetch(`${base}/status`)
    console.log(await res.text())
    return
  }
  if (cmd === 'list' || !cmd) {
    const res = await fetch(`${base}/shares`)
    console.log(await res.text())
    return
  }
  if (cmd === 'remove' && id) {
    const res = await fetch(`${base}/shares/${id}`, { method: 'DELETE' })
    console.log(await res.text())
    return
  }
  console.log('usage: leprechaun-seeder status | list | remove <id>')
}

main().catch(() => {
  console.error('status service is not reachable on localhost')
  process.exit(1)
})
