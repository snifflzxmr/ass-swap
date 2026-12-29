import { createHash } from 'node:crypto'
import { getXmrQuote } from '@/lib/xmr-price'
import { moneroAddressKind } from '@/lib/monero-address'
import { isSocialAdmin, type SocialUser } from './auth'
import { newId, nowIso, sqlGet, sqlRun } from './db'
import { SocialError } from './http'
import { paymentBundle, twelveDecimal, validTxid, verifyOnChain } from '@/lib/bazaar/xmrpay'
import { userByUsername } from './accounts'

export const VERIFIED_USD = 10
export const QUOTE_TTL_MS = 30 * 60 * 1000
export const UNDERPAY_RATIO = 0.98

export type VerifiedOrder = {
  id: string
  user_id: string
  fingerprint: string
  address: string
  amount_xmr: string
  usd_per_xmr: string
  status: string
  expires_at: string
  created_at: string
}

type PriceFn = () => Promise<number | null>
type VerifyFn = typeof verifyOnChain

const hooks = globalThis as unknown as { socialVerifiedPrice?: PriceFn; socialVerifiedVerify?: VerifyFn }

export function setVerifiedTestHooks(input: { price?: PriceFn; verify?: VerifyFn }) {
  hooks.socialVerifiedPrice = input.price
  hooks.socialVerifiedVerify = input.verify
}

function receiveAddress(): string {
  const address = process.env.SOCIAL_VERIFIED_XMR_ADDRESS?.trim() ?? ''
  const kind = moneroAddressKind(address)
  if (!address || (kind !== 'standard' && kind !== 'subaddress')) {
    throw new SocialError('Verified checkout needs SOCIAL_VERIFIED_XMR_ADDRESS.', 503)
  }
  return address
}

async function orderAddress(): Promise<string> {
  const primary = receiveAddress()
  const viewKey = process.env.SOCIAL_VERIFIED_VIEW_KEY?.trim() ?? ''
  if (!/^[0-9a-f]{64}$/i.test(viewKey)) return primary
  const count = await sqlGet<{ n: number }>('select count(*) as n from social_verified_orders')
  const index = Number(count?.n ?? 0) + 1
  const monero = await import('monero-ts')
  const wallet = await monero.createWalletKeys({
    networkType: 'mainnet',
    primaryAddress: primary,
    privateViewKey: viewKey
  })
  try {
    return await wallet.getAddress(0, index)
  } finally {
    await wallet.close()
  }
}

async function usdPerXmr(): Promise<number> {
  if (hooks.socialVerifiedPrice) {
    const price = await hooks.socialVerifiedPrice()
    if (!price) throw new SocialError('The Monero price is unavailable. Try again shortly.', 503)
    return price
  }
  const quote = await getXmrQuote()
  if (!quote) throw new SocialError('The Monero price is unavailable. Try again shortly.', 503)
  return quote.usd
}

export function xmrForUsd(usd: number, usdPerXmr: number): string {
  return twelveDecimal((usd / usdPerXmr).toFixed(12))
}

export function acceptsPayment(receivedXmr: number, expectedXmr: string): boolean {
  return receivedXmr + 1e-12 >= Number(expectedXmr) * UNDERPAY_RATIO
}

export function txHash(txid: string): string {
  return createHash('sha256').update(txid.trim().toLowerCase()).digest('hex')
}

export async function currentOrder(user: SocialUser): Promise<VerifiedOrder | null> {
  return (
    (await sqlGet<VerifiedOrder>(
      `select id, user_id, fingerprint, address, amount_xmr, usd_per_xmr, status, expires_at, created_at
         from social_verified_orders where user_id = ? order by created_at desc limit 1`,
      [user.id]
    )) ?? null
  )
}

export async function startVerifiedOrder(user: SocialUser): Promise<VerifiedOrder> {
  const existing = await currentOrder(user)
  if (existing && existing.status !== 'verified' && existing.expires_at > nowIso()) return existing
  const price = await usdPerXmr()
  const order: VerifiedOrder = {
    id: newId('vrf'),
    user_id: user.id,
    fingerprint: user.pgp_fingerprint,
    address: await orderAddress(),
    amount_xmr: xmrForUsd(VERIFIED_USD, price),
    usd_per_xmr: String(price),
    status: 'waiting',
    expires_at: new Date(Date.now() + QUOTE_TTL_MS).toISOString(),
    created_at: nowIso()
  }
  await sqlRun(
    `insert into social_verified_orders (id, user_id, fingerprint, address, amount_xmr, usd_per_xmr, status, expires_at, created_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [order.id, order.user_id, order.fingerprint, order.address, order.amount_xmr, order.usd_per_xmr, order.status, order.expires_at, order.created_at]
  )
  return order
}

export function orderPayment(order: VerifiedOrder) {
  return paymentBundle(order.address, order.amount_xmr, order.id)
}

export async function submitVerifiedProof(user: SocialUser, txid: string, txKey: string): Promise<VerifiedOrder> {
  const order = await currentOrder(user)
  if (!order) throw new SocialError('Start a verified quote first.', 400)
  if (order.expires_at <= nowIso() && order.status !== 'verified') throw new SocialError('That quote expired. Start a new one.', 400)
  const cleanTxid = txid.trim().toLowerCase()
  const cleanKey = txKey.trim().toLowerCase()
  if (!validTxid(cleanTxid) || !/^[0-9a-f]{64}$/.test(cleanKey)) throw new SocialError('Paste a transaction id and transaction key.', 400)
  const hash = txHash(cleanTxid)
  const used = await sqlGet('select tx_hash from social_verified_tx where tx_hash = ?', [hash])
  if (used) throw new SocialError('That transaction was already used.', 409)
  const verify = hooks.socialVerifiedVerify ?? verifyOnChain
  const floor = twelveDecimal((Number(order.amount_xmr) * UNDERPAY_RATIO).toFixed(12))
  const result = await verify({
    txid: cleanTxid,
    proof: cleanKey,
    address: order.address,
    amount: floor,
    alreadyUsed: async () => Boolean(await sqlGet('select tx_hash from social_verified_tx where tx_hash = ?', [hash]))
  })
  if (!result.paid || !acceptsPayment(result.receivedXmr, order.amount_xmr)) {
    if (result.confirmations < 1 && result.receivedXmr > 0) {
      await sqlRun(`update social_verified_orders set status = 'confirming' where id = ?`, [order.id])
      return { ...order, status: 'confirming' }
    }
    throw new SocialError('That payment does not match this quote.', 400)
  }
  if (result.confirmations < 1) {
    await sqlRun(`update social_verified_orders set status = 'confirming' where id = ?`, [order.id])
    return { ...order, status: 'confirming' }
  }
  await sqlRun('insert into social_verified_tx (tx_hash) values (?)', [hash])
  await sqlRun(`update social_verified_orders set status = 'verified' where id = ?`, [order.id])
  await sqlRun('update social_users set paid_verified = 1 where id = ?', [user.id])
  return { ...order, status: 'verified' }
}

export async function grantVerified(admin: SocialUser, username: string, grant: boolean) {
  if (!isSocialAdmin(admin)) throw new SocialError('Admin access required.', 403)
  const user = await userByUsername(username)
  if (!user) throw new SocialError('User not found.', 404)
  await sqlRun('update social_users set paid_verified = ? where id = ?', [grant ? 1 : 0, user.id])
}
