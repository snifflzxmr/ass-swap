import { asFlag } from '@/lib/bazaar/flags'
import { isBanned, type SocialUser } from './auth'
import { nowIso, sqlAll, sqlGet, sqlRun } from './db'
import { MUTE_WORD_MAX, MUTE_WORDS_MAX, MUTES_MAX, USERNAME_RE } from './flags'
import { SocialError, boundedText } from './http'
import { userByUsername } from './accounts'
import type { SocialPost } from './service'

export type MuteState = {
  mutedIds: Set<string>
  words: string[]
  hide18: boolean
}

function cleanWord(value: string): string {
  const word = boundedText(value, MUTE_WORD_MAX).toLowerCase()
  if (!word) throw new SocialError('Write a word to mute.', 400)
  if (word.length > MUTE_WORD_MAX) throw new SocialError(`Muted words must be ${MUTE_WORD_MAX} characters or fewer.`, 400)
  return word
}

export async function muteStateFor(viewer: SocialUser | null): Promise<MuteState> {
  if (!viewer) return { mutedIds: new Set(), words: [], hide18: false }
  const muted = await sqlAll<{ muted_id: string }>('select muted_id from social_mutes where user_id = ?', [viewer.id])
  const words = await sqlAll<{ word: string }>('select word from social_muted_words where user_id = ?', [viewer.id])
  return {
    mutedIds: new Set(muted.map(row => row.muted_id)),
    words: words.map(row => row.word),
    hide18: asFlag(viewer.hide_18plus)
  }
}

export function postHiddenByMute(
  post: SocialPost,
  viewer: SocialUser | null,
  state: MuteState,
  extraText: string[] = []
): boolean {
  if (!viewer || post.user_id === viewer.id) return false
  if (state.mutedIds.has(post.user_id)) return true
  const haystack = [post.body, ...extraText].join('\n').toLowerCase()
  if (state.words.some(word => haystack.includes(word))) return true
  if (state.hide18 && (asFlag(post.adult) || asFlag(post.author_adult))) return true
  return false
}

export function quoteHiddenReason(
  post: SocialPost,
  viewer: SocialUser | null,
  state: MuteState,
  extraText: string[] = []
): 'muted' | 'adult' | null {
  if (!viewer || post.user_id === viewer.id) return null
  if (state.mutedIds.has(post.user_id)) return 'muted'
  const haystack = [post.body, ...extraText].join('\n').toLowerCase()
  if (state.words.some(word => haystack.includes(word))) return 'muted'
  if (state.hide18 && (asFlag(post.adult) || asFlag(post.author_adult))) return 'adult'
  return null
}

export async function muteUser(user: SocialUser, username: string): Promise<void> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  const name = username.trim().toLowerCase()
  if (!USERNAME_RE.test(name)) throw new SocialError('User not found.', 404)
  const target = await userByUsername(name)
  if (!target || isBanned(target)) throw new SocialError('User not found.', 404)
  if (target.id === user.id) throw new SocialError('You cannot mute yourself.', 400)
  const existing = await sqlGet('select muted_id from social_mutes where user_id = ? and muted_id = ?', [user.id, target.id])
  if (existing) return
  const count = await sqlGet<{ n: number }>('select count(*) as n from social_mutes where user_id = ?', [user.id])
  if (Number(count?.n ?? 0) >= MUTES_MAX) throw new SocialError('You have muted too many accounts.', 400)
  await sqlRun('insert into social_mutes (user_id, muted_id, created_at) values (?, ?, ?)', [user.id, target.id, nowIso()])
}

export async function unmuteUser(user: SocialUser, username: string): Promise<void> {
  const name = username.trim().toLowerCase()
  if (!USERNAME_RE.test(name)) throw new SocialError('User not found.', 404)
  const target = await userByUsername(name)
  if (!target) throw new SocialError('User not found.', 404)
  await sqlRun('delete from social_mutes where user_id = ? and muted_id = ?', [user.id, target.id])
}

export async function isMuted(user: SocialUser, targetId: string): Promise<boolean> {
  return Boolean(await sqlGet('select muted_id from social_mutes where user_id = ? and muted_id = ?', [user.id, targetId]))
}

export async function listMutedAccounts(user: SocialUser): Promise<Array<{ username: string }>> {
  return sqlAll<{ username: string }>(
    `select u.username from social_mutes m
       join social_users u on u.id = m.muted_id
      where m.user_id = ?
      order by u.username`,
    [user.id]
  )
}

export async function addMutedWord(user: SocialUser, raw: string): Promise<void> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  const word = cleanWord(raw)
  const existing = await sqlGet('select word from social_muted_words where user_id = ? and word = ?', [user.id, word])
  if (existing) return
  const count = await sqlGet<{ n: number }>('select count(*) as n from social_muted_words where user_id = ?', [user.id])
  if (Number(count?.n ?? 0) >= MUTE_WORDS_MAX) throw new SocialError('You have muted too many words.', 400)
  await sqlRun('insert into social_muted_words (user_id, word, created_at) values (?, ?, ?)', [user.id, word, nowIso()])
}

export async function removeMutedWord(user: SocialUser, raw: string): Promise<void> {
  const word = boundedText(raw, MUTE_WORD_MAX).toLowerCase()
  await sqlRun('delete from social_muted_words where user_id = ? and word = ?', [user.id, word])
}

export async function listMutedWords(user: SocialUser): Promise<string[]> {
  const rows = await sqlAll<{ word: string }>('select word from social_muted_words where user_id = ? order by word', [user.id])
  return rows.map(row => row.word)
}

export async function setHide18Plus(user: SocialUser, hide: boolean): Promise<void> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  await sqlRun('update social_users set hide_18plus = ? where id = ?', [hide ? 1 : 0, user.id])
}

export async function setProfile18Plus(user: SocialUser, adult: boolean): Promise<void> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  await sqlRun('update social_users set profile_adult = ? where id = ?', [adult ? 1 : 0, user.id])
}

export async function purgeMutesForUser(userId: string): Promise<void> {
  await sqlRun('delete from social_mutes where user_id = ? or muted_id = ?', [userId, userId])
  await sqlRun('delete from social_muted_words where user_id = ?', [userId])
}
