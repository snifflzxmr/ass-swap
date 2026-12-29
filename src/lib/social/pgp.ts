import { createHash, randomBytes } from 'node:crypto'
import * as openpgp from 'openpgp'
import { BazaarError } from '@/lib/bazaar/http'
import {
  encryptToKeys,
  extractChallengeCode,
  isPgpFingerprint,
  normalizeFingerprint,
  parsePublicKey,
  PGP_CHALLENGE_TTL_MS,
  rejectPgpSecrets,
  verifyClearsign
} from '@/lib/bazaar/pgp'
import { hashesEqual } from './auth'
import { newId, nowIso, sqlGet, sqlRun } from './db'
import { SocialError } from './http'

export { isPgpFingerprint, normalizeFingerprint, parsePublicKey, extractChallengeCode }

export type SocialPgpPurpose = 'register' | 'login'

export type IssuedSocialChallenge = {
  challengeId: string
  fingerprint: string
  encryptedChallenge: string
  cleartextChallenge: string
  expiresAt: string
}

type ChallengeRow = {
  id: string
  purpose: string
  username: string | null
  user_id: string | null
  fingerprint: string
  public_key: string
  code_hash: string
  challenge: string
  encrypted_challenge: string
  expires_at: string
  consumed_at: string | null
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function wrapPgpError(error: unknown): never {
  if (error instanceof BazaarError) throw new SocialError(error.message, error.status)
  throw error
}

export async function parseSocialPublicKey(armored: string) {
  try {
    return await parsePublicKey(armored)
  } catch (error) {
    wrapPgpError(error)
  }
}

function challengeText(purpose: SocialPgpPurpose, challengeId: string, nonce: string): string {
  return `leprechaun-social-pgp:v1:${purpose}:${challengeId}:${nonce}`
}

function encryptedPayload(challenge: string, code: string): string {
  return `Leprechaun Social PGP verification\nChallenge: ${challenge}\nCode: ${code}\n`
}

export async function issueSocialChallenge(input: {
  purpose: SocialPgpPurpose
  publicKey: string
  username?: string | null
  userId?: string | null
}): Promise<IssuedSocialChallenge> {
  const parsed = await parseSocialPublicKey(input.publicKey)
  const challengeId = newId('pgp')
  const nonce = randomBytes(24).toString('base64url')
  const code = randomBytes(18).toString('base64url')
  const challenge = challengeText(input.purpose, challengeId, nonce)
  const expiresAt = new Date(Date.now() + PGP_CHALLENGE_TTL_MS).toISOString()
  let encryptedChallenge: string
  try {
    encryptedChallenge = await encryptToKeys([parsed.armored], encryptedPayload(challenge, code))
  } catch (error) {
    wrapPgpError(error)
  }
  await sqlRun(
    `insert into social_pgp_challenges (
        id, purpose, username, user_id, fingerprint, public_key, code_hash, challenge, encrypted_challenge, expires_at, consumed_at, created_at
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, null, ?)`,
    [
      challengeId,
      input.purpose,
      input.username ?? null,
      input.userId ?? null,
      parsed.fingerprint,
      parsed.armored,
      sha256Hex(code),
      challenge,
      encryptedChallenge,
      expiresAt,
      nowIso()
    ]
  )
  return {
    challengeId,
    fingerprint: parsed.fingerprint,
    encryptedChallenge,
    cleartextChallenge: challenge,
    expiresAt
  }
}

export async function loadSocialChallenge(challengeId: string): Promise<ChallengeRow | null> {
  const id = String(challengeId ?? '').trim()
  if (!/^pgp_[a-z0-9]+$/.test(id)) return null
  return (
    (await sqlGet<ChallengeRow>(
      `select id, purpose, username, user_id, fingerprint, public_key, code_hash, challenge, encrypted_challenge, expires_at, consumed_at
         from social_pgp_challenges where id = ?`,
      [id]
    )) ?? null
  )
}

export async function consumeSocialChallenge(input: {
  challengeId: string
  purpose: SocialPgpPurpose
  code?: string
  signedChallenge?: string
}): Promise<ChallengeRow> {
  const challengeId = String(input.challengeId ?? '').trim()
  if (!/^pgp_[a-z0-9]+$/.test(challengeId)) throw new SocialError('That PGP challenge is invalid.', 400)
  const row = await loadSocialChallenge(challengeId)
  if (!row || row.purpose !== input.purpose) throw new SocialError('That PGP challenge is invalid.', 400)
  if (row.consumed_at) throw new SocialError('That PGP challenge was already used.', 400)
  if (row.expires_at <= nowIso()) throw new SocialError('That PGP challenge has expired.', 400)

  const signed = String(input.signedChallenge ?? '').trim()
  const proof = String(input.code ?? '').trim()
  const signedBlock = [signed, proof].find(value => value.includes('-----BEGIN PGP SIGNED MESSAGE-----'))
  if (signedBlock) {
    try {
      await verifyClearsign(row.public_key, signedBlock, row.challenge)
    } catch (error) {
      wrapPgpError(error)
    }
  } else if (proof) {
    const code = extractChallengeCode(proof)
    if (!hashesEqual(sha256Hex(code), row.code_hash)) throw new SocialError('That PGP verification code is wrong.', 400)
  } else {
    throw new SocialError('Paste the decrypted code or a cleartext-signed challenge.', 400)
  }

  const consumed = await sqlGet<{ id: string }>(
    `update social_pgp_challenges set consumed_at = ? where id = ? and consumed_at is null and expires_at > ? returning id`,
    [nowIso(), challengeId, nowIso()]
  )
  if (!consumed) throw new SocialError('That PGP challenge was already used.', 400)
  return row
}

export async function fingerprintTaken(fingerprint: string): Promise<boolean> {
  const row = await sqlGet<{ id: string }>('select id from social_users where pgp_fingerprint = ?', [fingerprint])
  return Boolean(row)
}

export async function usernameTaken(username: string): Promise<boolean> {
  const row = await sqlGet<{ id: string }>('select id from social_users where username = ?', [username])
  return Boolean(row)
}

export async function verifySignedPost(armoredKey: string, signed: string): Promise<string> {
  const block = signed.replaceAll('\r\n', '\n').trim()
  try {
    rejectPgpSecrets(block)
  } catch (error) {
    wrapPgpError(error)
  }
  if (block.length > 8_000) throw new SocialError('Signed post is too long.', 400)
  if (!block.includes('-----BEGIN PGP SIGNED MESSAGE-----')) {
    throw new SocialError('Paste a cleartext-signed PGP message.', 400)
  }
  const parsedKey = await parseSocialPublicKey(armoredKey)
  let message: openpgp.CleartextMessage
  try {
    message = await openpgp.readCleartextMessage({ cleartextMessage: block })
  } catch {
    throw new SocialError('That signed post could not be parsed.', 400)
  }
  try {
    const key = await openpgp.readKey({ armoredKey: parsedKey.armored })
    const result = await openpgp.verify({ message, verificationKeys: key })
    const signature = result.signatures[0]
    if (!signature) throw new Error('missing signature')
    await signature.verified
  } catch {
    throw new SocialError('The PGP signature could not be verified.', 400)
  }
  return message.getText().replaceAll('\r\n', '\n').trimEnd()
}
