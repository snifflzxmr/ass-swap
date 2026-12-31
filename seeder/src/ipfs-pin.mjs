import { createHash } from 'node:crypto'

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

function base32(bytes) {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += BASE32[(value >> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31]
  return out
}

export function rawCid(bytes) {
  const digest = createHash('sha256').update(bytes).digest()
  return `b${base32(Buffer.concat([Buffer.from([0x01, 0x55, 0x12, 0x20]), digest]))}`
}

export function readIpfsConfig(env = process.env) {
  return {
    enabled: env.SEEDER_IPFS === '1',
    api: env.SEEDER_IPFS_API || 'http://127.0.0.1:5001',
    gateway: env.SEEDER_IPFS_GATEWAY || 'http://127.0.0.1:8080'
  }
}

async function kubo(api, path, body) {
  const response = await fetch(`${api.replace(/\/$/, '')}${path}`, { method: 'POST', body })
  if (!response.ok) throw new Error('ipfs request failed')
  const text = await response.text()
  return text ? JSON.parse(text) : {}
}

export async function pinCiphertext(config, bytes) {
  if (!config.enabled) throw new Error('ipfs pin is off')
  const form = new FormData()
  form.set('file', new Blob([bytes]), 'lepseed.bin')
  const added = await kubo(config.api, '/api/v0/block/put?cid-codec=raw&mhtype=sha2-256&pin=true', form)
  const cid = added.Key || added.Cid || ''
  const expected = rawCid(bytes)
  if (cid !== expected) throw new Error('ipfs cid mismatch')
  return cid
}

export async function unpinCid(config, cid) {
  if (!config.enabled || !cid) return
  await kubo(config.api, `/api/v0/pin/rm?arg=${encodeURIComponent(cid)}`)
}

export async function pinPresent(config, cid) {
  if (!config.enabled || !cid) return false
  try {
    await kubo(config.api, `/api/v0/pin/ls?arg=${encodeURIComponent(cid)}&type=recursive`)
    return true
  } catch {
    return false
  }
}
