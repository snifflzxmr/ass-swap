import { USERNAME_RE, BIO_MAX, RESERVED_USERNAMES } from './flags'
import { createSession, destroyAllSessions, isBanned, SOCIAL_USER_COLUMNS, type SocialUser } from './auth'
import { newId, nowIso, sqlGet, sqlRun } from './db'
import { SocialError, boundedText, looksLikeSeed } from './http'
import { BAZAAR_SHOP_ERROR, normalizeBazaarShopUrl } from './bazaar-shop'
import {
  consumeSocialChallenge,
  fingerprintTaken,
  isPgpFingerprint,
  issueSocialChallenge,
  normalizeFingerprint,
  parseSocialPublicKey,
  usernameTaken,
  type IssuedSocialChallenge
} from './pgp'

function normalizeUsername(value: string): string {
  return value.trim().toLowerCase()
}

export function assertUsername(username: string): string {
  const name = normalizeUsername(username)
  if (!USERNAME_RE.test(name)) throw new SocialError('Username must be 3 to 24 characters: lowercase letters, digits, underscore.', 400)
  if (RESERVED_USERNAMES.has(name)) throw new SocialError('That username is reserved.', 400)
  return name
}

export async function startRegister(username: string, publicKey: string): Promise<IssuedSocialChallenge> {
  const name = assertUsername(username)
  if (await usernameTaken(name)) throw new SocialError('That username is taken.', 409)
  const parsed = await parseSocialPublicKey(publicKey)
  if (await fingerprintTaken(parsed.fingerprint)) throw new SocialError('That PGP key is already registered.', 409)
  return issueSocialChallenge({ purpose: 'register', publicKey: parsed.armored, username: name })
}

export async function finishRegister(challengeId: string, proof: string): Promise<{ user: SocialUser; token: string }> {
  const row = await consumeSocialChallenge({ challengeId, purpose: 'register', code: proof })
  const username = assertUsername(row.username ?? '')
  if (await usernameTaken(username)) throw new SocialError('That username is taken.', 409)
  if (await fingerprintTaken(row.fingerprint)) throw new SocialError('That PGP key is already registered.', 409)
  const id = newId('usr')
  const created = nowIso()
  await sqlRun(
    `insert into social_users (id, username, pgp_public_key, pgp_fingerprint, bio, is_banned, created_at)
     values (?, ?, ?, ?, '', 0, ?)`,
    [id, username, row.public_key, row.fingerprint, created]
  )
  const user = await sqlGet<SocialUser>(
    `select ${SOCIAL_USER_COLUMNS} from social_users where id = ?`,
    [id]
  )
  if (!user) throw new SocialError('Account could not be created.', 500)
  return { user, token: await createSession(user.id) }
}

async function findLoginUser(identity: string): Promise<SocialUser | null> {
  const raw = identity.trim()
  if (!raw) return null
  if (isPgpFingerprint(raw)) {
    return (
      (await sqlGet<SocialUser>(
        `select ${SOCIAL_USER_COLUMNS} from social_users where pgp_fingerprint = ?`,
        [normalizeFingerprint(raw)]
      )) ?? null
    )
  }
  const username = normalizeUsername(raw)
  if (!USERNAME_RE.test(username)) return null
  return (
    (await sqlGet<SocialUser>(
      `select ${SOCIAL_USER_COLUMNS} from social_users where username = ?`,
      [username]
    )) ?? null
  )
}

export async function startLogin(identity: string): Promise<IssuedSocialChallenge> {
  const user = await findLoginUser(identity)
  if (!user) throw new SocialError('No Social account matches that username or fingerprint.', 404)
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  return issueSocialChallenge({
    purpose: 'login',
    publicKey: user.pgp_public_key,
    username: user.username,
    userId: user.id
  })
}

export async function finishLogin(challengeId: string, proof: string): Promise<{ user: SocialUser; token: string }> {
  const row = await consumeSocialChallenge({ challengeId, purpose: 'login', code: proof })
  if (!row.user_id) throw new SocialError('That PGP challenge is invalid.', 400)
  const user = await sqlGet<SocialUser>(
    `select ${SOCIAL_USER_COLUMNS} from social_users where id = ?`,
    [row.user_id]
  )
  if (!user) throw new SocialError('Account not found.', 404)
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  return { user, token: await createSession(user.id) }
}

export async function updateBio(user: SocialUser, bio: string): Promise<void> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  const text = boundedText(bio, BIO_MAX)
  if (text.length > BIO_MAX) throw new SocialError(`Bio must be ${BIO_MAX} characters or fewer.`, 400)
  if (looksLikeSeed(text) || text.toUpperCase().includes('PRIVATE KEY')) {
    throw new SocialError('Do not paste a seed phrase or private key.', 400)
  }
  await sqlRun('update social_users set bio = ? where id = ?', [text, user.id])
}

export async function updateBazaarShopUrl(user: SocialUser, raw: string): Promise<void> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  const normalized = normalizeBazaarShopUrl(raw)
  if (normalized === null) throw new SocialError(BAZAAR_SHOP_ERROR, 400)
  await sqlRun('update social_users set bazaar_shop_url = ? where id = ?', [normalized || null, user.id])
}

export async function userByUsername(username: string): Promise<SocialUser | null> {
  const name = normalizeUsername(username)
  if (!USERNAME_RE.test(name)) return null
  return (
    (await sqlGet<SocialUser>(
      `select ${SOCIAL_USER_COLUMNS} from social_users where username = ?`,
      [name]
    )) ?? null
  )
}

export async function banUser(admin: SocialUser, username: string, reason: string): Promise<void> {
  const target = await userByUsername(username)
  if (!target) throw new SocialError('User not found.', 404)
  if (target.id === admin.id) throw new SocialError('You cannot ban yourself.', 403)
  const note = boundedText(reason, 400)
  if (note.length > 400) throw new SocialError('Ban reason must be 400 characters or fewer.', 400)
  await sqlRun('update social_users set is_banned = 1, ban_reason = ?, paid_verified = 0 where id = ?', [note || null, target.id])
  await destroyAllSessions(target.id)
  const { purgeMediaForUser } = await import('./media')
  await purgeMediaForUser(target.id)
  const { purgeAvatarForUser } = await import('./profile-avatar')
  await purgeAvatarForUser(target.id)
  const { purgeBannerForUser } = await import('./profile-banner')
  await purgeBannerForUser(target.id)
  const { purgeNotificationsForUser } = await import('./notifications')
  await purgeNotificationsForUser(target.id)
  const { purgeTagsForUser } = await import('./search')
  await purgeTagsForUser(target.id)
  const { purgeBookmarksForUser } = await import('./bookmarks')
  await purgeBookmarksForUser(target.id)
  const { purgeListsForUser } = await import('./lists')
  await purgeListsForUser(target.id)
  const { purgePollsForUser } = await import('./polls')
  await purgePollsForUser(target.id)
  const { purgeQuotesForUser } = await import('./service')
  await purgeQuotesForUser(target.id)
  const { purgeDmsForUser } = await import('./dm')
  await purgeDmsForUser(target.id)
  const { purgeMutesForUser } = await import('./mutes')
  await purgeMutesForUser(target.id)
}

export async function unbanUser(username: string): Promise<void> {
  const target = await userByUsername(username)
  if (!target) throw new SocialError('User not found.', 404)
  await sqlRun('update social_users set is_banned = 0, ban_reason = null where id = ?', [target.id])
}
