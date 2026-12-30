import { isBanned, isSocialAdmin, type SocialUser } from './auth'
import { newId, nowIso, sqlAll, sqlGet, sqlRun } from './db'
import { HIDE_PENDING_REVIEW_REASON, POST_ID_RE, REPORT_ID_RE, REPORT_REASONS, USERNAME_RE } from './flags'
import { SocialError, boundedText } from './http'
import { getPost } from './service'
import { banUser, unbanUser, userByUsername } from './accounts'

export type SocialReport = {
  id: string
  reporter_id: string
  reporter_username: string
  reporter_verified?: number | boolean | string | null
  target_type: string
  target_id: string
  reason: string
  status: string
  created_at: string
}

export async function createReport(user: SocialUser, input: { targetType: string; targetId: string; reason: string }) {
  if (isBanned(user)) throw new SocialError('This account is banned.', 403)
  const targetType = input.targetType === 'profile' ? 'profile' : input.targetType === 'post' ? 'post' : ''
  if (!targetType) throw new SocialError('Unknown report target.', 400)
  const reason = boundedText(input.reason, 400)
  if (!REPORT_REASONS.includes(reason as (typeof REPORT_REASONS)[number])) {
    throw new SocialError('Choose a report reason.', 400)
  }

  let targetId = input.targetId.trim()
  if (targetType === 'post') {
    if (!POST_ID_RE.test(targetId)) throw new SocialError('Post not found.', 404)
    const post = await getPost(targetId)
    if (!post || post.deleted_at) throw new SocialError('Post not found.', 404)
  } else {
    targetId = targetId.toLowerCase()
    if (!USERNAME_RE.test(targetId)) throw new SocialError('User not found.', 404)
    const profile = await userByUsername(targetId)
    if (!profile) throw new SocialError('User not found.', 404)
  }

  await sqlRun(
    `insert into social_reports (id, reporter_id, target_type, target_id, reason, status, created_at)
     values (?, ?, ?, ?, ?, 'open', ?)`,
    [newId('rpt'), user.id, targetType, targetId, reason, nowIso()]
  )
  if (targetType === 'post' && reason === HIDE_PENDING_REVIEW_REASON) {
    await sqlRun('update social_posts set hidden_review = 1 where id = ?', [targetId])
  }
}

async function resolveReportsForMissingPosts() {
  await sqlRun(
    `update social_reports set status = 'resolved'
      where status = 'open' and target_type = 'post'
        and target_id not in (select id from social_posts where deleted_at is null)`
  )
}

export async function listOpenReports(admin: SocialUser): Promise<SocialReport[]> {
  if (!isSocialAdmin(admin)) throw new SocialError('Admin access required.', 403)
  await resolveReportsForMissingPosts()
  return sqlAll<SocialReport>(
    `select r.id, r.reporter_id, u.username as reporter_username, u.paid_verified as reporter_verified, r.target_type, r.target_id, r.reason, r.status, r.created_at
       from social_reports r join social_users u on u.id = r.reporter_id
      where r.status = 'open'
      order by r.created_at desc
      limit 100`
  )
}

export async function resolveReport(admin: SocialUser, reportId: string) {
  if (!isSocialAdmin(admin)) throw new SocialError('Admin access required.', 403)
  if (!REPORT_ID_RE.test(reportId)) throw new SocialError('Report not found.', 404)
  const row = await sqlGet<{ id: string }>('select id from social_reports where id = ?', [reportId])
  if (!row) throw new SocialError('Report not found.', 404)
  await sqlRun(`update social_reports set status = 'resolved' where id = ?`, [reportId])
}

export async function adminBan(admin: SocialUser, username: string, reason: string) {
  if (!isSocialAdmin(admin)) throw new SocialError('Admin access required.', 403)
  await banUser(admin, username, reason)
}

export async function adminUnban(admin: SocialUser, username: string) {
  if (!isSocialAdmin(admin)) throw new SocialError('Admin access required.', 403)
  await unbanUser(username)
}

export async function listBannedUsers(admin: SocialUser) {
  if (!isSocialAdmin(admin)) throw new SocialError('Admin access required.', 403)
  return sqlAll<{ username: string; ban_reason: string | null; created_at: string }>(
    `select username, ban_reason, created_at from social_users where is_banned = 1 order by username`
  )
}
