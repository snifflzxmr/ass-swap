import { isBanned, type SocialUser } from './auth'
import { userByUsername } from './accounts'
import { hasActiveSubscription } from './access'
import { monetizationOpen } from './creator'
import { newId, nowIso, sqlAll, sqlGet, sqlRun } from './db'
import { DM_CIPHER_MAX, DM_ID_RE, MSG_ID_RE, USERNAME_RE } from './flags'
import { SocialError, boundedText } from './http'
import { deleteMediaBytes, getMediaBytes, putMediaBytes } from './media-store'

export type DmConversation = {
  id: string
  user_lo: string
  user_hi: string
  request_for: string | null
  accepted: number
  updated_at: string
}

export type DmMessage = {
  id: string
  conversation_id: string
  sender_id: string
  recipient_id: string
  ciphertext: string
  creator_wrap: string | null
  buyer_wrap: string | null
  price_usd: string | null
  locked: number
  created_at: string
  read_at: string | null
}

export function assertArmored(value: string, label = 'Messages') {
  const text = String(value ?? '').trim()
  if (!text.startsWith('-----BEGIN PGP MESSAGE-----') || !text.includes('-----END PGP MESSAGE-----')) {
    throw new SocialError(`${label} must be encrypted before they are sent.`, 400)
  }
  if (text.length > DM_CIPHER_MAX) throw new SocialError('That encrypted message is too large.', 413)
  return text
}

function pair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a]
}

export async function isBlocked(a: string, b: string): Promise<boolean> {
  return Boolean(
    await sqlGet(
      `select blocker_id from social_dm_blocks
        where (blocker_id = ? and blocked_id = ?) or (blocker_id = ? and blocked_id = ?)`,
      [a, b, b, a]
    )
  )
}

async function follows(followerId: string, followeeId: string): Promise<boolean> {
  return Boolean(await sqlGet('select follower_id from social_follows where follower_id = ? and followee_id = ?', [followerId, followeeId]))
}

export async function conversationFor(user: SocialUser, id: string): Promise<DmConversation> {
  if (!DM_ID_RE.test(id)) throw new SocialError('Conversation not found.', 404)
  const row = await sqlGet<DmConversation>(
    'select id, user_lo, user_hi, request_for, accepted, updated_at from social_dm_conversations where id = ?',
    [id]
  )
  if (!row || (row.user_lo !== user.id && row.user_hi !== user.id)) throw new SocialError('Conversation not found.', 404)
  return row
}

export async function openConversation(user: SocialUser, username: string): Promise<DmConversation> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  const peer = await userByUsername(username)
  if (!peer || isBanned(peer)) throw new SocialError('User not found.', 404)
  if (peer.id === user.id) throw new SocialError('You cannot message yourself.', 400)
  if (await isBlocked(user.id, peer.id)) throw new SocialError('Messages with this account are blocked.', 403)
  const [lo, hi] = pair(user.id, peer.id)
  const existing = await sqlGet<DmConversation>(
    'select id, user_lo, user_hi, request_for, accepted, updated_at from social_dm_conversations where user_lo = ? and user_hi = ?',
    [lo, hi]
  )
  if (existing) return existing
  const theyFollow = await follows(peer.id, user.id)
  const id = newId('dm')
  const now = nowIso()
  await sqlRun(
    `insert into social_dm_conversations (id, user_lo, user_hi, request_for, accepted, updated_at)
     values (?, ?, ?, ?, ?, ?)`,
    [id, lo, hi, theyFollow ? null : peer.id, theyFollow ? 1 : 0, now]
  )
  return { id, user_lo: lo, user_hi: hi, request_for: theyFollow ? null : peer.id, accepted: theyFollow ? 1 : 0, updated_at: now }
}

async function inboxAllowed(sender: SocialUser, recipient: SocialUser): Promise<boolean> {
  if (!monetizationOpen(recipient) || !recipient.dm_inbox_usd) return true
  if (await hasActiveSubscription(sender.id, recipient.id)) return true
  return Boolean(
    await sqlGet('select buyer_id from social_dm_inbox_pass where buyer_id = ? and creator_id = ?', [sender.id, recipient.id])
  )
}

export async function sendMessage(
  user: SocialUser,
  input: {
    username: string
    ciphertext: string
    creatorWrap?: string
    buyerWrap?: string
    priceUsd?: string
    attachment?: string
  }
) {
  const convo = await openConversation(user, input.username)
  const peerId = convo.user_lo === user.id ? convo.user_hi : convo.user_lo
  const peer = await sqlGet<SocialUser>(
    `select id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, ban_reason, created_at, creator_enabled, creator_affirmed, creator_xmr_address, creator_admin_disabled, dm_inbox_usd
       from social_users where id = ?`,
    [peerId]
  )
  if (!peer) throw new SocialError('User not found.', 404)
  if (!(await inboxAllowed(user, peer))) {
    throw new SocialError('This creator charges for messages from people who are not subscribed.', 402)
  }
  const ciphertext = assertArmored(input.ciphertext)
  const price = String(input.priceUsd ?? '').trim()
  const paid = Boolean(price)
  if (paid && !monetizationOpen(user)) throw new SocialError('Turn on creator sales before sending a paid message.', 400)
  if (paid && !/^\d+(\.\d{1,2})?$/.test(price)) throw new SocialError('Enter a message price in USD.', 400)
  const creatorWrap = paid ? assertArmored(input.creatorWrap ?? '', 'Paid messages') : null
  const buyerWrap = paid ? assertArmored(input.buyerWrap ?? '', 'Paid messages') : null
  const id = newId('msg')
  const now = nowIso()
  await sqlRun(
    `insert into social_dm_messages
      (id, conversation_id, sender_id, recipient_id, ciphertext, creator_wrap, buyer_wrap, price_usd, locked, created_at, read_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, null)`,
    [id, convo.id, user.id, peer.id, ciphertext, creatorWrap, buyerWrap, paid ? Number(price).toFixed(2) : null, paid ? 1 : 0, now]
  )
  if (input.attachment) {
    const blob = assertArmored(input.attachment, 'Attachments')
    const blobId = newId('dmb')
    const key = await putMediaBytes(blobId, Buffer.from(blob, 'utf8'), 'application/pgp-encrypted')
    await sqlRun('insert into social_dm_blobs (id, message_id, ciphertext) values (?, ?, ?)', [blobId, id, key])
  }
  await sqlRun('update social_dm_conversations set updated_at = ? where id = ?', [now, convo.id])
  return { id, conversationId: convo.id }
}

export async function listConversations(user: SocialUser, tab: 'inbox' | 'requests') {
  const rows = await sqlAll<
    DmConversation & { peer_username: string; unread: number; last_locked: number | null }
  >(
    `select c.id, c.user_lo, c.user_hi, c.request_for, c.accepted, c.updated_at,
            u.username as peer_username,
            (select count(*) from social_dm_messages m where m.conversation_id = c.id and m.recipient_id = ? and m.read_at is null) as unread,
            (select locked from social_dm_messages m where m.conversation_id = c.id order by created_at desc limit 1) as last_locked
       from social_dm_conversations c
       join social_users u on u.id = case when c.user_lo = ? then c.user_hi else c.user_lo end
      where (c.user_lo = ? or c.user_hi = ?)
      order by c.updated_at desc
      limit 80`,
    [user.id, user.id, user.id, user.id]
  )
  return rows.filter(row => {
    const request = row.request_for === user.id && !row.accepted
    return tab === 'requests' ? request : !request
  })
}

export async function conversationMessages(user: SocialUser, conversationId: string) {
  const convo = await conversationFor(user, conversationId)
  const rows = await sqlAll<DmMessage>(
    `select id, conversation_id, sender_id, recipient_id, ciphertext, creator_wrap, buyer_wrap, price_usd, locked, created_at, read_at
       from social_dm_messages where conversation_id = ? order by created_at asc limit 200`,
    [convo.id]
  )
  await sqlRun('update social_dm_messages set read_at = ? where conversation_id = ? and recipient_id = ? and read_at is null', [
    nowIso(),
    convo.id,
    user.id
  ])
  const blobs = await sqlAll<{ id: string; message_id: string }>('select id, message_id from social_dm_blobs where message_id in (select id from social_dm_messages where conversation_id = ?)', [
    convo.id
  ])
  return {
    conversation: convo,
    messages: rows.map(row => {
      const mine = row.sender_id === user.id
      const unlocked = !row.locked || mine
      return {
        id: row.id,
        senderId: row.sender_id,
        recipientId: row.recipient_id,
        ciphertext: unlocked ? row.ciphertext : '',
        wrap: mine ? row.creator_wrap : unlocked ? row.buyer_wrap : null,
        priceUsd: row.price_usd,
        locked: Boolean(row.locked) && !mine,
        createdAt: row.created_at,
        attachments: blobs.filter(blob => blob.message_id === row.id).map(blob => blob.id)
      }
    })
  }
}

export async function unlockPaidMessage(buyerId: string, messageId: string) {
  if (!MSG_ID_RE.test(messageId)) return
  await sqlRun('update social_dm_messages set locked = 0 where id = ? and recipient_id = ?', [messageId, buyerId])
}

export async function grantInboxPass(buyerId: string, creatorId: string, orderId: string) {
  const existing = await sqlGet('select buyer_id from social_dm_inbox_pass where buyer_id = ? and creator_id = ?', [buyerId, creatorId])
  if (!existing) {
    await sqlRun('insert into social_dm_inbox_pass (buyer_id, creator_id, order_id, created_at) values (?, ?, ?, ?)', [
      buyerId,
      creatorId,
      orderId,
      nowIso()
    ])
  }
}

export async function loadDmBlob(user: SocialUser, blobId: string) {
  const row = await sqlGet<{ id: string; message_id: string; ciphertext: string; sender_id: string; recipient_id: string; locked: number }>(
    `select b.id, b.message_id, b.ciphertext, m.sender_id, m.recipient_id, m.locked
       from social_dm_blobs b join social_dm_messages m on m.id = b.message_id
      where b.id = ?`,
    [blobId]
  )
  if (!row || (row.sender_id !== user.id && row.recipient_id !== user.id)) throw new SocialError('Attachment not found.', 404)
  if (row.locked && row.recipient_id === user.id) throw new SocialError('Attachment not found.', 404)
  const bytes = row.ciphertext.startsWith('db:') || row.ciphertext.includes('/') ? await getMediaBytes(row.ciphertext) : Buffer.from(row.ciphertext, 'utf8')
  if (!bytes) throw new SocialError('Attachment not found.', 404)
  return bytes
}

export async function unreadCount(user: SocialUser): Promise<number> {
  const row = await sqlGet<{ n: number }>(
    `select count(*) as n from social_dm_messages m
     where m.recipient_id = ? and m.read_at is null`,
    [user.id]
  )
  return Number(row?.n ?? 0)
}

export async function acceptRequest(user: SocialUser, conversationId: string) {
  const convo = await conversationFor(user, conversationId)
  if (convo.request_for !== user.id) throw new SocialError('Conversation not found.', 404)
  await sqlRun('update social_dm_conversations set accepted = 1, request_for = null where id = ?', [convo.id])
}

export async function blockUser(user: SocialUser, username: string) {
  const peer = await userByUsername(username)
  if (!peer) throw new SocialError('User not found.', 404)
  if (peer.id === user.id) throw new SocialError('You cannot block yourself.', 400)
  const existing = await sqlGet('select blocker_id from social_dm_blocks where blocker_id = ? and blocked_id = ?', [user.id, peer.id])
  if (!existing) {
    await sqlRun('insert into social_dm_blocks (blocker_id, blocked_id, created_at) values (?, ?, ?)', [user.id, peer.id, nowIso()])
  }
}

export async function reportConversation(user: SocialUser, conversationId: string, excerpt: string) {
  const convo = await conversationFor(user, conversationId)
  const note = boundedText(excerpt, 1000)
  if (!note) throw new SocialError('Attach the decrypted excerpt you want moderators to see.', 400)
  await sqlRun(
    `insert into social_reports (id, reporter_id, target_type, target_id, reason, status, created_at)
     values (?, ?, 'conversation', ?, ?, 'open', ?)`,
    [newId('rpt'), user.id, convo.id, note, nowIso()]
  )
}

export async function purgeDmsForUser(userId: string) {
  const convos = await sqlAll<{ id: string }>('select id from social_dm_conversations where user_lo = ? or user_hi = ?', [userId, userId])
  for (const convo of convos) {
    const blobs = await sqlAll<{ id: string; ciphertext: string }>(
      'select b.id, b.ciphertext from social_dm_blobs b join social_dm_messages m on m.id = b.message_id where m.conversation_id = ?',
      [convo.id]
    )
    for (const blob of blobs) {
      if (blob.ciphertext.startsWith('db:') || blob.ciphertext.includes('/')) await deleteMediaBytes(blob.ciphertext)
      await sqlRun('delete from social_dm_blobs where id = ?', [blob.id])
    }
    await sqlRun('delete from social_dm_messages where conversation_id = ?', [convo.id])
    await sqlRun('delete from social_dm_conversations where id = ?', [convo.id])
  }
  await sqlRun('delete from social_dm_blocks where blocker_id = ? or blocked_id = ?', [userId, userId])
  await sqlRun('delete from social_dm_inbox_pass where buyer_id = ? or creator_id = ?', [userId, userId])
}

export async function peerPublicKey(username: string) {
  const name = username.trim().toLowerCase()
  if (!USERNAME_RE.test(name)) throw new SocialError('User not found.', 404)
  const peer = await userByUsername(name)
  if (!peer || isBanned(peer)) throw new SocialError('User not found.', 404)
  return { username: peer.username, publicKey: peer.pgp_public_key }
}
