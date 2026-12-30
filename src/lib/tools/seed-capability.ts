import { bytesToHex, hexToBytes, randomBytes } from '@/lib/tools/bytes'

export function newSeedSecret(): Uint8Array {
  return randomBytes(32)
}

export function encodeSeedCapability(sessionId: string, seedSecret: Uint8Array): string {
  return `seed1.${sessionId}.${bytesToHex(seedSecret)}`
}

export function decodeSeedCapability(value: string): { sessionId: string; seedSecret: Uint8Array } | null {
  const parts = value.trim().split('.')
  if (parts.length !== 3 || parts[0] !== 'seed1') return null
  const seedSecret = hexToBytes(parts[2] ?? '')
  if (!/^[0-9a-f]{16}$/.test(parts[1] ?? '') || !seedSecret || seedSecret.length !== 32) return null
  return { sessionId: parts[1]!, seedSecret }
}

export function encodeInboxCapability(sessionId: string, inboxSecret: Uint8Array): string {
  return `inbox1.${sessionId}.${bytesToHex(inboxSecret)}`
}

export function decodeInboxCapability(value: string): { sessionId: string; inboxSecret: Uint8Array } | null {
  const parts = value.trim().split('.')
  if (parts.length !== 3 || parts[0] !== 'inbox1') return null
  const inboxSecret = hexToBytes(parts[2] ?? '')
  if (!/^[0-9a-f]{16}$/.test(parts[1] ?? '') || !inboxSecret || inboxSecret.length !== 32) return null
  return { sessionId: parts[1]!, inboxSecret }
}
