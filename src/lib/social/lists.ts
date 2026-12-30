import { isBanned, type SocialUser } from './auth'
import { userByUsername } from './accounts'
import { newId, nowIso, sqlAll, sqlGet, sqlRun } from './db'
import { LIST_ID_RE, LIST_MEMBERS_MAX, LIST_NAME_MAX, LISTS_PER_USER, PAGE_SIZE, USERNAME_RE } from './flags'
import { SocialError, boundedText } from './http'
import { decoratePosts, type SocialPost, type TimelineItem } from './service'

export type SocialList = {
  id: string
  user_id: string
  name: string
  created_at: string
  member_count: number
}

function cleanName(value: string): string {
  const name = boundedText(value, LIST_NAME_MAX)
  if (!name) throw new SocialError('Name the list.', 400)
  if (name.length > LIST_NAME_MAX) throw new SocialError(`List names must be ${LIST_NAME_MAX} characters or fewer.`, 400)
  return name
}

async function ownedList(user: SocialUser, listId: string): Promise<SocialList> {
  if (!LIST_ID_RE.test(listId)) throw new SocialError('List not found.', 404)
  const row = await sqlGet<SocialList>(
    `select l.id, l.user_id, l.name, l.created_at,
            (select count(*) from social_list_members m where m.list_id = l.id) as member_count
       from social_lists l
      where l.id = ? and l.user_id = ?`,
    [listId, user.id]
  )
  if (!row) throw new SocialError('List not found.', 404)
  return { ...row, member_count: Number(row.member_count) || 0 }
}

export async function createList(user: SocialUser, name: string): Promise<SocialList> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  const count = await sqlGet<{ n: number }>('select count(*) as n from social_lists where user_id = ?', [user.id])
  if (Number(count?.n ?? 0) >= LISTS_PER_USER) throw new SocialError('You already have the maximum number of lists.', 400)
  const id = newId('lst')
  const created = nowIso()
  const clean = cleanName(name)
  await sqlRun('insert into social_lists (id, user_id, name, created_at) values (?, ?, ?, ?)', [id, user.id, clean, created])
  return { id, user_id: user.id, name: clean, created_at: created, member_count: 0 }
}

export async function deleteList(user: SocialUser, listId: string): Promise<void> {
  await ownedList(user, listId)
  await sqlRun('delete from social_list_members where list_id = ?', [listId])
  await sqlRun('delete from social_lists where id = ? and user_id = ?', [listId, user.id])
}

export async function renameList(user: SocialUser, listId: string, name: string): Promise<SocialList> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  const list = await ownedList(user, listId)
  const clean = cleanName(name)
  await sqlRun('update social_lists set name = ? where id = ? and user_id = ?', [clean, listId, user.id])
  return { ...list, name: clean }
}

export async function listUserLists(user: SocialUser): Promise<SocialList[]> {
  const rows = await sqlAll<SocialList>(
    `select l.id, l.user_id, l.name, l.created_at,
            (select count(*) from social_list_members m where m.list_id = l.id) as member_count
       from social_lists l
      where l.user_id = ?
      order by l.created_at desc`,
    [user.id]
  )
  return rows.map(row => ({ ...row, member_count: Number(row.member_count) || 0 }))
}

export async function addListMember(user: SocialUser, listId: string, username: string): Promise<void> {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  await ownedList(user, listId)
  const name = username.trim().toLowerCase()
  if (!USERNAME_RE.test(name)) throw new SocialError('User not found.', 404)
  const target = await userByUsername(name)
  if (!target || isBanned(target)) throw new SocialError('User not found.', 404)
  const count = await sqlGet<{ n: number }>('select count(*) as n from social_list_members where list_id = ?', [listId])
  if (Number(count?.n ?? 0) >= LIST_MEMBERS_MAX) throw new SocialError('That list is full.', 400)
  const existing = await sqlGet('select user_id from social_list_members where list_id = ? and user_id = ?', [listId, target.id])
  if (!existing) {
    await sqlRun('insert into social_list_members (list_id, user_id, created_at) values (?, ?, ?)', [listId, target.id, nowIso()])
  }
}

export async function removeListMember(user: SocialUser, listId: string, username: string): Promise<void> {
  await ownedList(user, listId)
  const target = await userByUsername(username.trim().toLowerCase())
  if (!target) throw new SocialError('User not found.', 404)
  await sqlRun('delete from social_list_members where list_id = ? and user_id = ?', [listId, target.id])
}

export async function listMembers(user: SocialUser, listId: string) {
  await ownedList(user, listId)
  return sqlAll<{ username: string; pgp_fingerprint: string; avatar_updated_at: string | null; paid_verified: number | null }>(
    `select u.username, u.pgp_fingerprint, u.avatar_updated_at, u.paid_verified
       from social_list_members m join social_users u on u.id = m.user_id
      where m.list_id = ? and u.is_banned = 0
      order by u.username`,
    [listId]
  )
}

export async function listTimeline(
  user: SocialUser,
  listId: string,
  page: number
): Promise<{ list: SocialList; posts: TimelineItem[]; page: number; hasMore: boolean }> {
  const list = await ownedList(user, listId)
  const safePage = Math.max(1, Math.floor(page) || 1)
  const offset = (safePage - 1) * PAGE_SIZE
  const rows = await sqlAll<SocialPost>(
    `select p.id, p.user_id, p.parent_id, p.body, p.signed_body, p.signature_verified, p.like_count, p.reply_count, p.repost_count,
            p.deleted_at, p.created_at, u.username, u.pgp_fingerprint, u.is_banned as author_banned, u.paid_verified as author_verified,
            u.avatar_updated_at as author_avatar_updated_at
       from social_posts p join social_users u on u.id = p.user_id
      where p.parent_id is null and p.deleted_at is null and u.is_banned = 0
        and p.user_id in (select user_id from social_list_members where list_id = ?)
      order by p.created_at desc
      limit ? offset ?`,
    [listId, PAGE_SIZE + 1, offset]
  )
  const hasMore = rows.length > PAGE_SIZE
  return { list, posts: await decoratePosts(rows.slice(0, PAGE_SIZE), user), page: safePage, hasMore }
}

export async function listsContaining(user: SocialUser, username: string): Promise<string[]> {
  const target = await userByUsername(username)
  if (!target) return []
  const rows = await sqlAll<{ list_id: string }>(
    `select m.list_id from social_list_members m
       join social_lists l on l.id = m.list_id
      where l.user_id = ? and m.user_id = ?`,
    [user.id, target.id]
  )
  return rows.map(row => row.list_id)
}

export async function purgeListsForUser(userId: string): Promise<void> {
  const owned = await sqlAll<{ id: string }>('select id from social_lists where user_id = ?', [userId])
  for (const row of owned) {
    await sqlRun('delete from social_list_members where list_id = ?', [row.id])
  }
  await sqlRun('delete from social_lists where user_id = ?', [userId])
  await sqlRun('delete from social_list_members where user_id = ?', [userId])
}
