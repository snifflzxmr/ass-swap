import { createHash } from 'node:crypto'
import { asFlag } from '@/lib/bazaar/flags'
import { paymentBundle, twelveDecimal, validTxid, verifyOnChain } from '@/lib/bazaar/xmrpay'
import { moneroAddressKind } from '@/lib/monero-address'
import { getXmrQuote } from '@/lib/xmr-price'
import { isBanned, isSocialAdmin, type SocialUser } from './auth'
import { userByUsername } from './accounts'
import { hasActiveSubscription, hasPpvUnlock, hasSecretAccess, postVisibility } from './access'
import { newId, nowIso, sqlAll, sqlGet, sqlRun } from './db'
import {
  CREATOR_USD_MAX,
  CREATOR_USD_MIN,
  PAY_ID_RE,
  POST_ID_RE,
  SECRET_BLURB_MAX,
  SECRET_TERMS,
  SUBSCRIPTION_DAYS,
  type SecretTerm
} from './flags'
import { SocialError, boundedText, looksLikeSeed } from './http'
import { acceptsPayment, QUOTE_TTL_MS, xmrForUsd } from './verified'

async function postForPay(postId: string) {
  return sqlGet<{
    id: string
    user_id: string
    deleted_at: string | null
    visibility: string | null
    ppv_usd: string | null
  }>('select id, user_id, deleted_at, visibility, ppv_usd from social_posts where id = ?', [postId])
}

/** Basis points kept by the platform. Zero for now; quotes still record the rate so a later fee can split payouts. */
export const CREATOR_PLATFORM_FEE_BPS = 0

export type CreatorOrderKind = 'subscribe' | 'ppv' | 'tip' | 'secret' | 'dm' | 'inbox'

export type CreatorOrder = {
  id: string
  buyer_id: string
  creator_id: string
  kind: CreatorOrderKind
  post_id: string | null
  usd: string
  amount_xmr: string
  usd_per_xmr: string
  address: string
  fee_bps: number
  status: string
  expires_at: string
  created_at: string
  verified_at: string | null
}

type PriceFn = () => Promise<number | null>
type VerifyFn = typeof verifyOnChain

const hooks = globalThis as unknown as { socialCreatorPrice?: PriceFn; socialCreatorVerify?: VerifyFn }

export function setCreatorTestHooks(input: { price?: PriceFn; verify?: VerifyFn }) {
  hooks.socialCreatorPrice = input.price
  hooks.socialCreatorVerify = input.verify
}

export function txHash(txid: string): string {
  return createHash('sha256').update(txid.trim().toLowerCase()).digest('hex')
}

export function creatorPayout(usd: number, feeBps = CREATOR_PLATFORM_FEE_BPS): { creatorUsd: number; feeUsd: number; feeBps: number } {
  const safeBps = Number.isFinite(feeBps) && feeBps > 0 ? Math.min(Math.floor(feeBps), 10_000) : 0
  const feeUsd = Math.round(usd * safeBps) / 10_000
  return { creatorUsd: usd - feeUsd, feeUsd, feeBps: safeBps }
}

export function parseUsd(value: unknown, label: string): string {
  const raw = String(value ?? '').trim()
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new SocialError(`Enter a ${label} in USD.`, 400)
  const amount = Number(raw)
  if (!Number.isFinite(amount) || amount < CREATOR_USD_MIN || amount > CREATOR_USD_MAX) {
    throw new SocialError(`${label} must be between $${CREATOR_USD_MIN} and $${CREATOR_USD_MAX}.`, 400)
  }
  return amount.toFixed(2)
}

function creatorAddress(user: SocialUser): string {
  const address = String(user.creator_xmr_address ?? '').trim()
  const kind = moneroAddressKind(address)
  if (kind === 'integrated') throw new SocialError('Integrated addresses are not supported. Use a standard or subaddress.', 400)
  if (kind !== 'standard' && kind !== 'subaddress') throw new SocialError('Save a valid Monero address first.', 400)
  return address
}

export function monetizationOpen(
  user: Pick<SocialUser, 'creator_enabled' | 'creator_affirmed' | 'creator_xmr_address' | 'is_banned' | 'creator_admin_disabled'>
): boolean {
  if (isBanned(user) || asFlag(user.creator_admin_disabled)) return false
  if (!asFlag(user.creator_enabled) || !asFlag(user.creator_affirmed)) return false
  const kind = moneroAddressKind(String(user.creator_xmr_address ?? ''))
  return kind === 'standard' || kind === 'subaddress'
}

async function usdPerXmr(): Promise<number> {
  if (hooks.socialCreatorPrice) {
    const price = await hooks.socialCreatorPrice()
    if (!price) throw new SocialError('The Monero price is unavailable. Try again shortly.', 503)
    return price
  }
  const quote = await getXmrQuote()
  if (!quote) throw new SocialError('The Monero price is unavailable. Try again shortly.', 503)
  return quote.usd
}

export async function saveCreatorSettings(
  user: SocialUser,
  input: {
    address?: string
    subscriptionUsd?: string
    secretUsd?: string
    secretTerm?: string
    secretWithSub?: string
    secretBlurb?: string
    affirm?: string
    enable?: string
      profileAdult?: string
      dmInboxUsd?: string
  }
) {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  const address = String(input.address ?? '').trim()
  if (address) {
    const kind = moneroAddressKind(address)
    if (kind === 'integrated') throw new SocialError('Integrated addresses are not supported. Use a standard or subaddress.', 400)
    if (kind !== 'standard' && kind !== 'subaddress') throw new SocialError('Enter a valid Monero address.', 400)
  }
  const affirm = input.affirm === '1' || input.affirm === 'on' || asFlag(user.creator_affirmed)
  const enable = input.enable === '1' || input.enable === 'on'
  if (enable && !affirm) {
    throw new SocialError('Confirm that you own the content and that everyone depicted is 18 or older and consented.', 400)
  }
  if (enable && !address && !user.creator_xmr_address) throw new SocialError('Save a valid Monero address first.', 400)
  const subscriptionUsd = String(input.subscriptionUsd ?? '').trim() ? parseUsd(input.subscriptionUsd, 'monthly price') : user.subscription_usd ?? null
  const secretUsd = String(input.secretUsd ?? '').trim() ? parseUsd(input.secretUsd, 'Secret price') : user.secret_usd ?? null
  const termRaw = String(input.secretTerm ?? user.secret_term ?? 'lifetime')
  const secretTerm: SecretTerm = SECRET_TERMS.includes(termRaw as SecretTerm) ? (termRaw as SecretTerm) : 'lifetime'
  const secretWithSub = input.secretWithSub === '1' || input.secretWithSub === 'on' ? 1 : 0
  const blurb = boundedText(input.secretBlurb ?? user.secret_blurb ?? '', SECRET_BLURB_MAX)
  if (blurb.length > SECRET_BLURB_MAX) throw new SocialError(`Secret description must be ${SECRET_BLURB_MAX} characters or fewer.`, 400)
  if (looksLikeSeed(blurb) || blurb.toUpperCase().includes('BEGIN PGP PRIVATE KEY')) {
    throw new SocialError('Do not paste a seed phrase or private key.', 400)
  }
  const profileAdult = input.profileAdult === '1' || input.profileAdult === 'on' ? 1 : 0
  const dmInboxUsd = String(input.dmInboxUsd ?? '').trim() ? parseUsd(input.dmInboxUsd, 'message price') : input.dmInboxUsd === '' ? null : user.dm_inbox_usd ?? null
  await sqlRun(
    `update social_users
        set creator_xmr_address = ?, creator_enabled = ?, creator_affirmed = ?, subscription_usd = ?, secret_usd = ?,
            secret_term = ?, secret_with_sub = ?, secret_blurb = ?, profile_adult = ?, dm_inbox_usd = ?
      where id = ?`,
    [
      address || user.creator_xmr_address || null,
      enable ? 1 : 0,
      affirm ? 1 : 0,
      subscriptionUsd,
      secretUsd,
      secretTerm,
      secretWithSub,
      blurb,
      profileAdult,
      dmInboxUsd,
      user.id
    ]
  )
}

async function loadCreator(username: string): Promise<SocialUser> {
  const creator = await userByUsername(username)
  if (!creator || isBanned(creator) || !monetizationOpen(creator)) throw new SocialError('This creator is not selling access.', 400)
  return creator
}

async function openOrder(buyer: SocialUser, creator: SocialUser, kind: CreatorOrderKind, usd: string, postId: string | null): Promise<CreatorOrder> {
  if (buyer.id === creator.id) throw new SocialError('You cannot buy your own content.', 400)
  const existing = await sqlGet<CreatorOrder>(
    `select id, buyer_id, creator_id, kind, post_id, usd, amount_xmr, usd_per_xmr, address, fee_bps, status, expires_at, created_at, verified_at
       from social_creator_orders
      where buyer_id = ? and creator_id = ? and kind = ? and coalesce(post_id, '') = ? and status <> 'verified'
      order by created_at desc limit 1`,
    [buyer.id, creator.id, kind, postId ?? '']
  )
  if (existing && existing.expires_at > nowIso()) return existing
  const price = await usdPerXmr()
  const payout = creatorPayout(Number(usd))
  const order: CreatorOrder = {
    id: newId('pay'),
    buyer_id: buyer.id,
    creator_id: creator.id,
    kind,
    post_id: postId,
    usd,
    amount_xmr: xmrForUsd(payout.creatorUsd + payout.feeUsd, price),
    usd_per_xmr: String(price),
    address: creatorAddress(creator),
    fee_bps: payout.feeBps,
    status: 'waiting',
    expires_at: new Date(Date.now() + QUOTE_TTL_MS).toISOString(),
    created_at: nowIso(),
    verified_at: null
  }
  await sqlRun(
    `insert into social_creator_orders
      (id, buyer_id, creator_id, kind, post_id, usd, amount_xmr, usd_per_xmr, address, fee_bps, status, expires_at, created_at, verified_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      order.id,
      order.buyer_id,
      order.creator_id,
      order.kind,
      order.post_id,
      order.usd,
      order.amount_xmr,
      order.usd_per_xmr,
      order.address,
      order.fee_bps,
      order.status,
      order.expires_at,
      order.created_at,
      order.verified_at
    ]
  )
  return order
}

export async function startSubscribe(buyer: SocialUser, username: string): Promise<CreatorOrder> {
  const creator = await loadCreator(username)
  const usd = creator.subscription_usd ? parseUsd(creator.subscription_usd, 'monthly price') : ''
  if (!usd) throw new SocialError('This creator has not set a subscription price.', 400)
  return openOrder(buyer, creator, 'subscribe', usd, null)
}

export async function startPpv(buyer: SocialUser, postId: string): Promise<CreatorOrder> {
  if (!POST_ID_RE.test(postId)) throw new SocialError('Post not found.', 404)
  const post = await postForPay(postId)
  if (!post || post.deleted_at) throw new SocialError('Post not found.', 404)
  if (postVisibility(post.visibility) === 'secret' && !(await hasSecretAccess(buyer, post.user_id))) {
    throw new SocialError('Post not found.', 404)
  }
  if (postVisibility(post.visibility) !== 'ppv') throw new SocialError('That post is not pay-per-view.', 400)
  if (await hasPpvUnlock(buyer.id, post.id)) throw new SocialError('You already unlocked this post.', 400)
  const creator = await sqlGet<SocialUser>(
    `select id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, ban_reason, created_at, creator_xmr_address, creator_enabled, creator_affirmed, creator_admin_disabled
       from social_users where id = ?`,
    [post.user_id]
  )
  if (!creator || !monetizationOpen(creator)) throw new SocialError('This creator is not selling access.', 400)
  const usd = post.ppv_usd ? parseUsd(post.ppv_usd, 'unlock price') : ''
  if (!usd) throw new SocialError('That post has no unlock price.', 400)
  return openOrder(buyer, creator, 'ppv', usd, post.id)
}

export async function startSecret(buyer: SocialUser, username: string): Promise<CreatorOrder> {
  const creator = await loadCreator(username)
  if (await hasSecretAccess(buyer, creator.id)) throw new SocialError('You already have Secret access.', 400)
  const usd = creator.secret_usd ? parseUsd(creator.secret_usd, 'Secret price') : ''
  if (!usd) throw new SocialError('This creator has not set a Secret price.', 400)
  return openOrder(buyer, creator, 'secret', usd, null)
}

export async function startDmUnlock(buyer: SocialUser, messageId: string): Promise<CreatorOrder> {
  const row = await sqlGet<{ id: string; sender_id: string; recipient_id: string; price_usd: string | null; locked: number }>(
    'select id, sender_id, recipient_id, price_usd, locked from social_dm_messages where id = ?',
    [messageId]
  )
  if (!row || row.recipient_id !== buyer.id) throw new SocialError('Message not found.', 404)
  if (!row.locked) throw new SocialError('That message is already unlocked.', 400)
  const creator = await sqlGet<SocialUser>(
    `select id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, ban_reason, created_at, creator_xmr_address, creator_enabled, creator_affirmed, creator_admin_disabled
       from social_users where id = ?`,
    [row.sender_id]
  )
  if (!creator || !monetizationOpen(creator)) throw new SocialError('This creator is not selling access.', 400)
  const usd = row.price_usd ? parseUsd(row.price_usd, 'message price') : ''
  if (!usd) throw new SocialError('That message has no price.', 400)
  const order = await openOrder(buyer, creator, 'dm', usd, null)
  await sqlRun('update social_creator_orders set message_id = ? where id = ?', [row.id, order.id])
  return order
}

export async function startInboxPass(buyer: SocialUser, username: string): Promise<CreatorOrder> {
  const creator = await loadCreator(username)
  if (await hasActiveSubscription(buyer.id, creator.id)) throw new SocialError('Subscribers can already message this creator.', 400)
  const usd = creator.dm_inbox_usd ? parseUsd(creator.dm_inbox_usd, 'message price') : ''
  if (!usd) throw new SocialError('This creator does not charge for messages.', 400)
  return openOrder(buyer, creator, 'inbox', usd, null)
}

export async function startTip(buyer: SocialUser, input: { username: string; postId?: string; usd: string }): Promise<CreatorOrder> {
  const creator = await loadCreator(input.username)
  const usd = parseUsd(input.usd, 'tip')
  let postId: string | null = null
  if (input.postId) {
    if (!POST_ID_RE.test(input.postId)) throw new SocialError('Post not found.', 404)
    const post = await postForPay(input.postId)
    if (!post || post.deleted_at || post.user_id !== creator.id) throw new SocialError('Post not found.', 404)
    if (postVisibility(post.visibility) === 'secret' && !(await hasSecretAccess(buyer, creator.id))) {
      throw new SocialError('Post not found.', 404)
    }
    postId = post.id
  }
  return openOrder(buyer, creator, 'tip', usd, postId)
}

export async function orderForBuyer(buyer: SocialUser, orderId: string): Promise<CreatorOrder> {
  if (!PAY_ID_RE.test(orderId)) throw new SocialError('Quote not found.', 404)
  const order = await sqlGet<CreatorOrder>(
    `select id, buyer_id, creator_id, kind, post_id, usd, amount_xmr, usd_per_xmr, address, fee_bps, status, expires_at, created_at, verified_at
       from social_creator_orders where id = ?`,
    [orderId]
  )
  if (!order || order.buyer_id !== buyer.id) throw new SocialError('Quote not found.', 404)
  return order
}

export function orderPayment(order: CreatorOrder) {
  return paymentBundle(order.address, order.amount_xmr, order.id)
}

async function grantAccess(order: CreatorOrder) {
  const now = nowIso()
  if (order.kind === 'subscribe') {
    const current = await sqlGet<{ expires_at: string; started_at: string }>(
      'select expires_at, started_at from social_subscriptions where subscriber_id = ? and creator_id = ?',
      [order.buyer_id, order.creator_id]
    )
    const base = current && current.expires_at > now ? Date.parse(current.expires_at) : Date.now()
    const expires = new Date(base + SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000).toISOString()
    if (current) {
      await sqlRun('update social_subscriptions set expires_at = ?, order_id = ? where subscriber_id = ? and creator_id = ?', [
        expires,
        order.id,
        order.buyer_id,
        order.creator_id
      ])
    } else {
      await sqlRun(
        'insert into social_subscriptions (subscriber_id, creator_id, expires_at, started_at, order_id) values (?, ?, ?, ?, ?)',
        [order.buyer_id, order.creator_id, expires, now, order.id]
      )
    }
  } else if (order.kind === 'ppv' && order.post_id) {
    const existing = await sqlGet('select post_id from social_unlocks where buyer_id = ? and post_id = ?', [order.buyer_id, order.post_id])
    if (!existing) {
      await sqlRun('insert into social_unlocks (buyer_id, post_id, order_id, created_at) values (?, ?, ?, ?)', [
        order.buyer_id,
        order.post_id,
        order.id,
        now
      ])
    }
  } else if (order.kind === 'secret') {
    const creator = await sqlGet<{ secret_term: string | null }>('select secret_term from social_users where id = ?', [order.creator_id])
    const term = creator?.secret_term === 'days30' ? 'days30' : 'lifetime'
    const current = await sqlGet<{ expires_at: string | null }>(
      'select expires_at from social_secret_access where buyer_id = ? and creator_id = ?',
      [order.buyer_id, order.creator_id]
    )
    let expires: string | null = null
    if (term === 'days30') {
      const base = current?.expires_at && current.expires_at > now ? Date.parse(current.expires_at) : Date.now()
      expires = new Date(base + SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000).toISOString()
    }
    if (current) {
      await sqlRun('update social_secret_access set expires_at = ?, order_id = ? where buyer_id = ? and creator_id = ?', [
        expires,
        order.id,
        order.buyer_id,
        order.creator_id
      ])
    } else {
      await sqlRun(
        'insert into social_secret_access (buyer_id, creator_id, expires_at, order_id, created_at) values (?, ?, ?, ?, ?)',
        [order.buyer_id, order.creator_id, expires, order.id, now]
      )
    }
  } else if (order.kind === 'dm') {
    const messageId = (await sqlGet<{ message_id: string | null }>('select message_id from social_creator_orders where id = ?', [order.id]))?.message_id
    if (messageId) {
      const { unlockPaidMessage } = await import('./dm')
      await unlockPaidMessage(order.buyer_id, messageId)
    }
  } else if (order.kind === 'inbox') {
    const { grantInboxPass } = await import('./dm')
    await grantInboxPass(order.buyer_id, order.creator_id, order.id)
  } else if (order.kind === 'tip') {
    await sqlRun(
      'insert into social_tips (id, from_id, to_id, post_id, usd, amount_xmr, order_id, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)',
      [newId('tip'), order.buyer_id, order.creator_id, order.post_id, order.usd, order.amount_xmr, order.id, now]
    )
  }
}

export async function submitCreatorProof(buyer: SocialUser, orderId: string, txid: string, txKey: string): Promise<CreatorOrder> {
  const order = await orderForBuyer(buyer, orderId)
  if (order.status === 'verified') return order
  const creator = await sqlGet<SocialUser>(
    `select id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, ban_reason, created_at, creator_xmr_address, creator_enabled, creator_affirmed, creator_admin_disabled
       from social_users where id = ?`,
    [order.creator_id]
  )
  if (!creator || !monetizationOpen(creator)) throw new SocialError('This creator is not selling access.', 400)
  if (order.expires_at <= nowIso()) throw new SocialError('That quote expired. Start a new one.', 400)
  const cleanTxid = txid.trim().toLowerCase()
  const cleanKey = txKey.trim().toLowerCase()
  if (!validTxid(cleanTxid) || !/^[0-9a-f]{64}$/.test(cleanKey)) throw new SocialError('Paste a transaction id and transaction key.', 400)
  const hash = txHash(cleanTxid)
  const used = await sqlGet('select tx_hash from social_creator_tx where tx_hash = ?', [hash])
  if (used) throw new SocialError('That transaction was already used.', 409)
  const verifiedUsed = await sqlGet('select tx_hash from social_verified_tx where tx_hash = ?', [hash])
  if (verifiedUsed) throw new SocialError('That transaction was already used.', 409)
  const verify = hooks.socialCreatorVerify ?? verifyOnChain
  const floor = twelveDecimal((Number(order.amount_xmr) * 0.98).toFixed(12))
  const result = await verify({
    txid: cleanTxid,
    proof: cleanKey,
    address: order.address,
    amount: floor,
    alreadyUsed: async () => Boolean(await sqlGet('select tx_hash from social_creator_tx where tx_hash = ?', [hash]))
  })
  if (!result.paid || !acceptsPayment(result.receivedXmr, order.amount_xmr)) {
    if (result.confirmations < 1 && result.receivedXmr > 0) {
      await sqlRun(`update social_creator_orders set status = 'confirming' where id = ?`, [order.id])
      return { ...order, status: 'confirming' }
    }
    throw new SocialError('That payment does not match this quote.', 400)
  }
  if (result.confirmations < 1) {
    await sqlRun(`update social_creator_orders set status = 'confirming' where id = ?`, [order.id])
    return { ...order, status: 'confirming' }
  }
  await sqlRun('insert into social_creator_tx (tx_hash) values (?)', [hash])
  const verifiedAt = nowIso()
  await sqlRun(`update social_creator_orders set status = 'verified', verified_at = ? where id = ?`, [verifiedAt, order.id])
  await grantAccess(order)
  return { ...order, status: 'verified', verified_at: verifiedAt }
}

export async function subscriptionState(viewer: SocialUser, creatorId: string) {
  const row = await sqlGet<{ expires_at: string }>(
    'select expires_at from social_subscriptions where subscriber_id = ? and creator_id = ?',
    [viewer.id, creatorId]
  )
  if (!row) return { active: false, expiresAt: null as string | null }
  return { active: row.expires_at > nowIso(), expiresAt: row.expires_at }
}

export async function secretVaultFor(viewer: SocialUser, creator: SocialUser) {
  const count = await sqlGet<{ n: number }>(
    `select count(*) as n from social_posts
      where user_id = ? and parent_id is null and deleted_at is null and visibility = 'secret' and coalesce(hidden_review, 0) = 0`,
    [creator.id]
  )
  const access = await hasSecretAccess(viewer, creator.id)
  const bought = await sqlGet<{ expires_at: string | null }>(
    'select expires_at from social_secret_access where buyer_id = ? and creator_id = ?',
    [viewer.id, creator.id]
  )
  return {
    count: Number(count?.n ?? 0),
    blurb: creator.secret_blurb ?? '',
    price: creator.secret_usd ?? '',
    term: creator.secret_term === 'days30' ? 'days30' : 'lifetime',
    withSub: asFlag(creator.secret_with_sub),
    access,
    expiresAt: bought?.expires_at ?? null,
    selling: monetizationOpen(creator) && Boolean(creator.secret_usd)
  }
}

export async function creatorDashboard(user: SocialUser) {
  const now = nowIso()
  const subscribers = await sqlGet<{ n: number }>(
    'select count(*) as n from social_subscriptions where creator_id = ? and expires_at > ?',
    [user.id, now]
  )
  const unlocks = await sqlGet<{ n: number; xmr: string | null }>(
    `select count(*) as n, coalesce(sum(cast(amount_xmr as real)), 0) as xmr
       from social_creator_orders where creator_id = ? and kind = 'ppv' and status = 'verified'`,
    [user.id]
  )
  const tips = await sqlGet<{ n: number; xmr: string | null }>(
    `select count(*) as n, coalesce(sum(cast(amount_xmr as real)), 0) as xmr
       from social_creator_orders where creator_id = ? and kind = 'tip' and status = 'verified'`,
    [user.id]
  )
  const secret = await sqlGet<{ n: number; xmr: string | null }>(
    `select count(*) as n, coalesce(sum(cast(amount_xmr as real)), 0) as xmr
       from social_creator_orders where creator_id = ? and kind = 'secret' and status = 'verified'`,
    [user.id]
  )
  const paidDm = await sqlGet<{ n: number; xmr: string | null }>(
    `select count(*) as n, coalesce(sum(cast(amount_xmr as real)), 0) as xmr
       from social_creator_orders where creator_id = ? and kind in ('dm', 'inbox') and status = 'verified'`,
    [user.id]
  )
  const subsPaid = await sqlGet<{ n: number; xmr: string | null }>(
    `select count(*) as n, coalesce(sum(cast(amount_xmr as real)), 0) as xmr
       from social_creator_orders where creator_id = ? and kind = 'subscribe' and status = 'verified'`,
    [user.id]
  )
  const locked = await sqlAll<{ id: string; visibility: string; ppv_usd: string | null; created_at: string; body: string }>(
    `select id, visibility, ppv_usd, created_at, body from social_posts
      where user_id = ? and deleted_at is null and parent_id is null and visibility in ('subscribers', 'ppv', 'secret')
      order by created_at desc limit 50`,
    [user.id]
  )
  const active = await sqlAll<{ username: string; expires_at: string }>(
    `select u.username, s.expires_at
       from social_subscriptions s join social_users u on u.id = s.subscriber_id
      where s.creator_id = ? and s.expires_at > ?
      order by s.expires_at desc limit 50`,
    [user.id, now]
  )
  return {
    subscriberCount: Number(subscribers?.n ?? 0),
    activeSubscribers: active,
    unlockCount: Number(unlocks?.n ?? 0),
    unlockXmr: Number(unlocks?.xmr ?? 0).toFixed(12),
    tipCount: Number(tips?.n ?? 0),
    tipXmr: Number(tips?.xmr ?? 0).toFixed(12),
    secretCount: Number(secret?.n ?? 0),
    secretXmr: Number(secret?.xmr ?? 0).toFixed(12),
    dmCount: Number(paidDm?.n ?? 0),
    dmXmr: Number(paidDm?.xmr ?? 0).toFixed(12),
    subscribeCount: Number(subsPaid?.n ?? 0),
    subscribeXmr: Number(subsPaid?.xmr ?? 0).toFixed(12),
    lockedPosts: locked
  }
}

export async function lockedCounts(userId: string) {
  const locked = await sqlGet<{ n: number }>(
    `select count(*) as n from social_posts
      where user_id = ? and parent_id is null and deleted_at is null and coalesce(hidden_review, 0) = 0
        and visibility in ('subscribers', 'ppv')`,
    [userId]
  )
  const media = await sqlGet<{ n: number }>(
    `select count(distinct p.id) as n
       from social_posts p join social_media m on m.post_id = p.id
      where p.user_id = ? and p.parent_id is null and p.deleted_at is null and coalesce(p.hidden_review, 0) = 0
        and coalesce(p.visibility, 'free') <> 'secret'`,
    [userId]
  )
  return { locked: Number(locked?.n ?? 0), media: Number(media?.n ?? 0) }
}

export async function setCreatorMonetization(admin: SocialUser, username: string, enabled: boolean) {
  if (!isSocialAdmin(admin)) throw new SocialError('Admin access required.', 403)
  const user = await userByUsername(username)
  if (!user) throw new SocialError('User not found.', 404)
  await sqlRun('update social_users set creator_admin_disabled = ? where id = ?', [enabled ? 0 : 1, user.id])
}
