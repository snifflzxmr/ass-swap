import { decodeInboxCapability } from '@/lib/tools/seed-capability'

/** Public Katana inbox capability. Empty when the deployment has not set one. */
export function configuredSeederInbox(): string {
  return (process.env.NEXT_PUBLIC_SEEDER_INBOX || '').trim()
}

export function resolveSeederInbox(pasted: string) {
  return decodeInboxCapability(configuredSeederInbox() || pasted)
}
